import type { ReactNode } from "react";
export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: string }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}
export function Status({ status }: { status: string }) {
  const tone = ["success", "active", "paid", "resolved", "earned", "operational"].includes(status)
    ? "success"
    : ["failed", "suspended", "refunded", "disabled", "reversed"].includes(status)
      ? "danger"
      : [
            "pending",
            "processing",
            "reserved",
            "manual_review",
            "in_progress",
            "created",
            "open",
          ].includes(status)
        ? "warning"
        : "neutral";
  return (
    <Badge tone={tone}>
      <span className="status-dot" />
      {status.replaceAll("_", " ")}
    </Badge>
  );
}
