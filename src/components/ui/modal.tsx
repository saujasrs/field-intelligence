"use client";

import { useEffect, useRef, type ReactNode } from "react";

export function Modal({ titleId, close, className = "", children }: { titleId: string; close: () => void; className?: string; children: ReactNode }) {
  const element = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = element.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog ref={element} className={`brief-dialog ${className}`} aria-labelledby={titleId} onCancel={event => {
    event.preventDefault();
    close();
  }}>{children}</dialog>;
}
