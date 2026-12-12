import { cn } from "@/lib/utils";

/** Title, one line of context, and the page's actions on the right. */
export function PageHeader({
  title,
  subtitle,
  currency,
  currencies,
  onCurrencyChange,
  children,
}: {
  title: string;
  subtitle: string;
  currency?: string;
  currencies?: string[];
  onCurrencyChange?: (currency: string) => void;
  children?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <div className="w-full min-w-0 sm:w-auto sm:flex-1">
        <h1 className="truncate text-[24px] font-bold leading-[30px] tracking-[-0.025em] text-ink lg:text-[27px] lg:leading-[34px]">
          {title}
        </h1>
        <p className="mt-0.5 text-[13.5px] text-ink-soft">{subtitle}</p>
      </div>

      {currencies && currencies.length > 1 && onCurrencyChange ? (
        <div
          role="group"
          aria-label="Currency"
          className="flex rounded-[12px] border border-line bg-white p-1"
        >
          {currencies.map((code) => (
            <button
              key={code}
              type="button"
              aria-pressed={code === currency}
              onClick={() => onCurrencyChange(code)}
              className={cn(
                "focus-ring h-8 rounded-[9px] px-3 text-[12.5px] font-semibold",
                code === currency
                  ? "bg-rail text-white"
                  : "text-ink-muted hover:bg-surface",
              )}
            >
              {code}
            </button>
          ))}
        </div>
      ) : null}

      {children}
    </header>
  );
}

export function EmptyCard({ title, text }: { title: string; text: string }) {
  return (
    <div className="card mt-5 p-12 text-center">
      <h2 className="text-[16px] font-semibold text-ink">{title}</h2>
      <p className="mx-auto mt-1 max-w-md text-pretty text-[13.5px] text-ink-soft">
        {text}
      </p>
    </div>
  );
}
