import type { ClientShare, LedgerSummary } from "@/lib/invoice-ledger";
import { money, plural } from "../format";

const BAR_COLORS = [
  "bg-brand",
  "bg-teal",
  "bg-[#f2c76e]",
  "bg-[#b9a5f7]",
  "bg-[#cfd3df]",
];

const MAX_CLIENTS = 5;

/** How quickly clients pay, the hours billed this year, and who the money comes from. */
export function Insights({
  summary,
  clients,
  currency,
  year,
}: {
  summary: LedgerSummary;
  clients: ClientShare[];
  currency: string;
  year: string;
}) {
  const total = clients.reduce((sum, { cents }) => sum + cents, 0);
  const shown = clients.slice(0, MAX_CLIENTS);
  const hours = summary.hoursThisYear;
  const unpaidCount = summary.counts.Open + summary.counts.Overdue;

  return (
    <section className="card flex h-full flex-col gap-5 p-5">
      <div>
        <h2 className="text-[16px] font-semibold text-ink">Insights</h2>
        <p className="mt-0.5 text-[12.5px] text-ink-soft">
          From your saved invoices
        </p>
      </div>

      <div className="rounded-[16px] border border-line p-4">
        <div className="flex items-center gap-4">
          <span className="tabular text-[32px] font-bold leading-none tracking-[-0.04em] text-ink">
            {summary.averageDaysToPay === null ? "—" : summary.averageDaysToPay}
          </span>
          <p className="min-w-0 text-[12.5px] leading-[17px] text-ink-soft">
            <b className="font-semibold text-ink">Days to get paid.</b>{" "}
            {summary.averageDaysToPay === null
              ? "Mark an invoice as paid to start measuring."
              : `Average from issue date to payment, over ${plural(summary.counts.Paid, "paid invoice")}.`}
          </p>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-3 text-[12.5px]">
        <div className="rounded-[14px] bg-surface p-3">
          <dt className="text-ink-soft">Hours billed {year}</dt>
          <dd className="tabular mt-1 text-[18px] font-bold tracking-[-0.02em] text-ink">
            {hours > 0
              ? hours.toLocaleString("en", { maximumFractionDigits: 2 })
              : "—"}
          </dd>
        </div>
        <div className="rounded-[14px] bg-surface p-3">
          <dt className="text-ink-soft">Waiting for payment</dt>
          <dd className="tabular mt-1 text-[18px] font-bold tracking-[-0.02em] text-ink">
            {unpaidCount === 0 ? "—" : plural(unpaidCount, "invoice")}
          </dd>
        </div>
      </dl>

      <div>
        <h3 className="mb-3 text-[13px] font-semibold text-ink-muted">
          Invoiced by client
        </h3>
        {shown.length === 0 ? (
          <p className="text-[12.5px] text-ink-soft">No sent invoices yet.</p>
        ) : (
          <ul className="space-y-3">
            {shown.map((client, index) => (
              <li key={client.buyer}>
                <div className="flex items-baseline justify-between gap-3 text-[12.5px]">
                  <span className="min-w-0 truncate font-medium text-ink">
                    {client.buyer}
                  </span>
                  <span className="tabular shrink-0 text-ink-soft">
                    {money(client.cents, currency)} ·{" "}
                    {plural(client.count, "invoice")}
                  </span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-strong">
                  <div
                    className={`h-full rounded-full ${BAR_COLORS[index % BAR_COLORS.length]}`}
                    style={{
                      width: `${total > 0 ? Math.max(2, (client.cents / total) * 100) : 0}%`,
                    }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
        {clients.length > shown.length ? (
          <p className="mt-3 text-[12.5px] text-ink-soft">
            And {plural(clients.length - shown.length, "more client")}.
          </p>
        ) : null}
      </div>
    </section>
  );
}
