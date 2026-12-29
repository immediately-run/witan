import type { ReactNode } from "react";

/** A view that has nothing else to show, and why. */
export default function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="notice">
      <p className="notice-title">{title}</p>
      {children}
    </div>
  );
}
