import { cn } from "@/lib/utils";

export interface PickerItem {
  id: string;
  title: string;
  subtitle: string;
  amount: string;
  badge?: React.ReactNode;
}

/** A titled list of invoices; one of them is selected and shown beside it. */
export function InvoicePicker({
  title,
  hint,
  items,
  selectedId,
  onSelect,
  emptyText,
}: {
  title: string;
  hint: string;
  items: PickerItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  emptyText: string;
}) {
  return (
    <section className="card p-3">
      <div className="flex items-baseline justify-between gap-3 px-2 pb-2 pt-1.5">
        <h2 className="text-[14.5px] font-semibold text-ink">{title}</h2>
        <span className="tabular text-[12.5px] text-ink-soft">{hint}</span>
      </div>
      {items.length === 0 ? (
        <p className="px-2 pb-2 text-[13px] text-ink-soft">{emptyText}</p>
      ) : (
        <ul className="space-y-1">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={item.id === selectedId}
                onClick={() => onSelect(item.id)}
                className={cn(
                  "focus-ring flex w-full items-center gap-3 rounded-[12px] px-2.5 py-2 text-left transition-colors",
                  item.id === selectedId ? "bg-brand-50" : "hover:bg-surface",
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-[13.5px] font-semibold text-ink">
                      {item.title}
                    </span>
                    {item.badge}
                  </span>
                  <span className="block truncate text-[12px] text-ink-soft">
                    {item.subtitle}
                  </span>
                </span>
                <span
                  className={cn(
                    "tabular shrink-0 text-[13.5px] font-semibold",
                    item.id === selectedId ? "text-brand-600" : "text-ink",
                  )}
                >
                  {item.amount}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Label over value, for the facts grid of a selected invoice. */
export function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-ink-soft">{label}</dt>
      <dd className="tabular mt-0.5 truncate text-[13.5px] font-semibold text-ink">
        {value}
      </dd>
    </div>
  );
}
