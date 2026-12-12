import { Search } from "lucide-react";
import { FilterPopover } from "./filterPopover";
import { examField } from "../examLibrary/examDialog";

export type StudentSortBy = "name" | "id";

export function StudentSearchInput({ value, onChange, sortBy = "name", onSortByChange }: {
  value: string;
  onChange: (value: string) => void;
  sortBy?: StudentSortBy;
  onSortByChange?: (sortBy: StudentSortBy) => void;
}) {
  return (
    <div className="flex min-w-0 w-full items-center gap-2 sm:max-w-xs">
      <label className="relative block min-w-0 flex-1">
        <span className="sr-only">Search students by name or student ID</span>
        <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-500" />
        <input
          type="search"
          aria-label="Search students by name or student ID"
          placeholder="Search name or student ID"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={`${examField} pl-9`}
        />
      </label>
      {onSortByChange && (
        <FilterPopover label="Sort students" activeCount={sortBy === "id" ? 1 : 0} onClear={() => onSortByChange("name")} compact showClear={false}>
          <fieldset>
            <legend className="mb-1 px-2 text-xs font-semibold text-stone-600">Sort by</legend>
            {([ ["name", "Name (A–Z)"], ["id", "Student number"] ] as const).map(([value, label]) => (
              <label key={value} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 hover:bg-[var(--color-base-200)]">
                <input type="radio" name="student-sort-by" value={value} checked={sortBy === value}
                  onChange={() => onSortByChange(value)} className="accent-[#465a3b]" />
                <span>{label}</span>
              </label>
            ))}
          </fieldset>
        </FilterPopover>
      )}
    </div>
  );
}
