import { useId, useState } from "react";
import { Flag } from "lucide-react";

export function QuestionFlagButton({ flagged, onToggle }: { flagged: boolean; onToggle: () => void }) {
  const tooltipId = useId();
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative" onMouseEnter={() => setVisible(true)} onMouseLeave={() => setVisible(false)}>
      <button type="button" aria-label={flagged ? "Unflag question" : "Flag question"}
        aria-pressed={flagged} aria-describedby={visible ? tooltipId : undefined}
        onFocus={() => setVisible(true)} onBlur={() => setVisible(false)}
        onKeyDown={(event) => { if (event.key === "Escape") setVisible(false); }}
        onClick={onToggle}
        className={"flex shrink-0 cursor-pointer items-center justify-center rounded-lg border p-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 " + (flagged ? "border-red-400 bg-red-100 text-red-700" : "border-red-200 bg-red-50 text-red-700 hover:bg-red-100")}>
        <Flag size={14} aria-hidden="true" className={flagged ? "fill-current" : ""} />
      </button>
      {visible && <span id={tooltipId} role="tooltip" className="absolute right-0 top-full z-20 w-60 max-w-[70vw] rounded-lg bg-[#101828] p-3 text-xs font-normal leading-relaxed text-white shadow-lg">
        {flagged ? "Remove this reminder." : "Mark this question as a reminder to revisit before submitting."} Flagging does not change your answer or score.
      </span>}
    </div>
  );
}
