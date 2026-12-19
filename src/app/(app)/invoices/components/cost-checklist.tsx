import type { CostBook, CostCategory } from "@/app/schema/costs";
import { Button } from "@/components/ui/button";

const SUGGESTIONS: { category: CostCategory; label: string; why: string }[] = [
  {
    category: "accounting",
    label: "Accountant and tax return",
    why: "A fixed cost for most freelancers, also when you work little.",
  },
  {
    category: "insurance",
    label: "Professional liability insurance",
    why: "Covers you when a mistake in your work costs the client money.",
  },
  {
    category: "hardware",
    label: "Laptop and phone",
    why: "Price divided by the years you use them, as a yearly cost.",
  },
  {
    category: "reserve",
    label: "Weeks without work",
    why: "Holiday, illness or a contract that ends. Nobody pays for those.",
  },
  {
    category: "bank",
    label: "Bank account and currency exchange",
    why: "Account fees and what is lost when money is exchanged.",
  },
  {
    category: "phone",
    label: "Phone and internet",
    why: "Enter the full bill and the part that is for work.",
  },
  {
    category: "training",
    label: "Courses, books and events",
    why: "What keeps your rate where it is.",
  },
];

/** Costs freelancers usually have and that are not in the list yet. */
export function CostChecklist({
  book,
  isBusy,
  onAdd,
  onDismiss,
  onSetTax,
}: {
  book: CostBook;
  isBusy: boolean;
  onAdd: (category: CostCategory, name: string) => void;
  onDismiss: (category: CostCategory) => void;
  onSetTax: () => void;
}) {
  const open = SUGGESTIONS.filter(
    ({ category }) =>
      !book.dismissed.includes(category) &&
      !book.costs.some((cost) => cost.category === category),
  );
  // Three at a time: a long list of things to do is a list nobody starts
  const shown = open.slice(0, 3);

  return (
    <section className="card h-full p-5" data-section="checklist">
      <h2 className="text-[16px] font-semibold text-ink">
        {book.taxPercent === null || open.length > 0
          ? "Probably missing"
          : "Nothing missing"}
      </h2>
      <p className="mt-0.5 text-pretty text-[12.5px] text-ink-soft">
        {book.taxPercent === null || open.length > 0
          ? "Costs most freelancers have. Until they are in, your margin looks better than it is."
          : "You have been through all the usual costs."}
      </p>

      <ul className="mt-3 divide-y divide-line-soft">
        {book.taxPercent === null ? (
          <li className="py-3">
            <p className="text-[13.5px] font-semibold text-ink">
              Tax and social contributions
            </p>
            <p className="mt-0.5 text-[12.5px] text-ink-soft">
              Usually the biggest one. Ask your accountant for the percentage
              and it is put aside from every month.
            </p>
            <Button
              _size="sm"
              className="mt-2"
              disabled={isBusy}
              onClick={onSetTax}
            >
              Set percentage
            </Button>
          </li>
        ) : null}
        {shown.map(({ category, label, why }) => (
          <li key={category} className="py-3">
            <p className="text-[13.5px] font-semibold text-ink">{label}</p>
            <p className="mt-0.5 text-[12.5px] text-ink-soft">{why}</p>
            <div className="mt-2 flex gap-2">
              <Button
                _size="sm"
                _variant="outline"
                disabled={isBusy}
                onClick={() => onAdd(category, label)}
              >
                Add
              </Button>
              <Button
                _size="sm"
                _variant="ghost"
                disabled={isBusy}
                onClick={() => onDismiss(category)}
              >
                I don&apos;t have this
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {open.length > shown.length ? (
        <p className="mt-2 text-[12.5px] text-ink-soft">
          {open.length - shown.length} more after these.
        </p>
      ) : null}
    </section>
  );
}
