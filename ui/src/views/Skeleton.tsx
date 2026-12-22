export interface SkeletonProps {
  /** How many bars stand in for the content's lines. */
  lines?: number;
  /** Fewer spacing, for a part of a view (a panel, a list's tail). */
  compact?: boolean;
  /** What VoiceOver reads. */
  label?: string;
}

/** A view's first load: blank for `--motion-delay`, then bars of the content's shape fade in and breathe, so
 *  a fast load shows no flash of it. Only at launch; later loads keep the previous view. */
export function Skeleton({ lines = 3, compact = false, label = "Loading…" }: SkeletonProps) {
  return (
    <div className="skeleton" role="status" data-compact={compact || undefined}>
      <span className="visually-hidden">{label}</span>
      {Array.from({ length: lines }, (_, at) => (
        <span key={at} className="skeleton__bar" aria-hidden="true" />
      ))}
    </div>
  );
}
