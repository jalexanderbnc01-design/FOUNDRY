import { SAMPLE_BADGE_LABEL, SAMPLE_TOOLTIP } from "@/lib/sampleContent";

/**
 * Marks built-in example content. The visible label is "Sample". Screen readers hear
 * the full explanation, and sighted users see it on hover (title).
 */
export function SampleBadge({ className = "" }: { className?: string }) {
  return (
    <span
      data-testid="sample-badge"
      title={SAMPLE_TOOLTIP}
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded border border-amber-400/60 bg-amber-100/80 px-1 text-[10px] font-semibold leading-4 text-amber-900 ${className}`}
    >
      {SAMPLE_BADGE_LABEL}
      <span className="sr-only">: {SAMPLE_TOOLTIP}</span>
    </span>
  );
}
