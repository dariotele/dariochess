"use client";

import { X } from "lucide-react";
import type { ReactNode } from "react";

export function Spinner({ className = "" }: { className?: string }) {
  return <span className={`spinner inline-block ${className}`} role="status" aria-label="Loading" />;
}

export function PageLoading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-24 text-muted">
      <Spinner /> {label}
    </div>
  );
}

export function ErrorBox({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-400">
      {children}
    </div>
  );
}

export function Modal({ title, children, onClose }: { title?: string; children: ReactNode; onClose?: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div className="card pop relative w-full max-w-md p-6 shadow-2xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        {onClose && (
          <button className="absolute right-3 top-3 text-muted hover:text-fg" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        )}
        {title && <h2 className="mb-3 text-xl font-extrabold">{title}</h2>}
        {children}
      </div>
    </div>
  );
}

export function downloadText(filename: string, text: string) {
  const blob = new Blob([text], { type: "application/x-chess-pgn" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
