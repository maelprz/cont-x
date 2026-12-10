import { Search } from "lucide-react";
import { examField } from "../examLibrary/examDialog";

export function StudentSearchInput({ value, onChange }: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="relative block min-w-0 w-full sm:max-w-xs">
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
  );
}
