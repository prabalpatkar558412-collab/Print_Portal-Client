import { Skeleton } from "@/components/ui/skeleton";
export default function Loading() {
  return (
    <div className="stack-form">
      <Skeleton className="h-16" />
      <div className="stats-grid">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-32" />
        ))}
      </div>
      <Skeleton className="h-96" />
    </div>
  );
}
