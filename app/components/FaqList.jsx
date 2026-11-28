import { ChevronDown } from 'lucide-react';

// Questions as native <details>: work without JavaScript, keyboard and screen reader friendly.
export function FaqList({ faqs, className = '' }) {
  if (!faqs?.length) return null;
  return (
    <ul className={`divide-y divide-rule border-y border-rule ${className}`}>
      {faqs.map((f) => (
        <li key={f.id}>
          <details className="group">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 font-semibold [&::-webkit-details-marker]:hidden">
              <span>{f.question}</span>
              <ChevronDown size={20} strokeWidth={1.75} className="shrink-0 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <p className="max-w-[65ch] whitespace-pre-line pb-5 text-slate">{f.answer}</p>
          </details>
        </li>
      ))}
    </ul>
  );
}
