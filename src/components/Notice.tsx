import type { ReactNode } from "react";

/** A view that has nothing else to show, and why. */
export default function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="notice">
      <h2 className="notice-title" tabIndex={-1}>{title}</h2>
      {children}
    </div>
  );
}
