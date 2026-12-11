import { useId, useState } from 'react';
import { CodeXml, Type } from 'lucide-react';

type ContentFormat = 'plain' | 'html';

export function ContentFormatToggle({ label, value, onChange }: {
  label: string; value: ContentFormat; onChange: (format: ContentFormat) => void;
}) {
  const id = useId();
  const [tooltip, setTooltip] = useState<ContentFormat | null>(null);
  return <div role="group" aria-label={label} className="flex gap-1 rounded-lg bg-stone-100 p-1">
    {([{ format: 'plain', label: 'Plain text', Icon: Type }, { format: 'html', label: 'HTML', Icon: CodeXml }] as const)
      .map(({ format, label, Icon }) => <div key={format} className="relative"
        onMouseEnter={() => setTooltip(format)} onMouseLeave={() => setTooltip(null)}>
        <button type="button" aria-label={label} aria-pressed={value === format}
          aria-describedby={tooltip === format ? `${id}-${format}` : undefined}
          onFocus={() => setTooltip(format)} onBlur={() => setTooltip(null)}
          onKeyDown={event => { if (event.key === 'Escape') setTooltip(null); }}
          onClick={() => onChange(format)}
          className={`flex size-8 items-center justify-center rounded-md focus-visible:outline-2 focus-visible:outline-[#465a3b] ${value === format ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-900'}`}>
          <Icon size={16} aria-hidden="true" />
        </button>
        {tooltip === format && <span id={`${id}-${format}`} role="tooltip"
          className="absolute right-0 bottom-full z-30 mb-1 whitespace-nowrap rounded-md bg-stone-900 px-2 py-1 text-xs font-medium text-white shadow-lg">{label}</span>}
      </div>)}
  </div>;
}
