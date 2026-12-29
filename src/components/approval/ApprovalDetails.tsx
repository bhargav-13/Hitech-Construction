import type { ApprovalInboxItem } from "@/lib/api";
import { inr } from "@/lib/format";

const num = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 3 });

/** The record behind a request — party, dates, money, items — so it can be judged without opening it (KAN-204). */
export function ApprovalDetails({ item }: { item: ApprovalInboxItem }) {
  const facts = item.facts ?? [];
  const rows = item.rows ?? [];
  if (!facts.length && !rows.length) return null;
  const has = (k: "quantity" | "rate" | "tax") => rows.some((r) => r[k] != null);
  return (
    <div className="space-y-3 rounded-lg border border-gray-200 bg-white p-3">
      {facts.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm lg:grid-cols-4">
          {facts.map((f, i) => (
            <div key={i} className={`min-w-0 ${f.value.length > 60 ? "col-span-2" : ""}`}>
              <dt className="text-[11px] text-gray-400">{f.label}</dt>
              <dd className="break-words whitespace-pre-line text-gray-800">{f.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-xs">
            <thead>
              <tr className="border-y border-gray-100 bg-gray-50 text-left text-gray-500">
                <th className="px-2 py-1.5 font-medium">Item</th>
                {has("quantity") && <th className="px-2 py-1.5 text-right font-medium">Qty</th>}
                {has("rate") && <th className="px-2 py-1.5 text-right font-medium">Rate</th>}
                {has("tax") && <th className="px-2 py-1.5 text-right font-medium">Tax</th>}
                <th className="px-2 py-1.5 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-b border-gray-50 align-top last:border-b-0">
                  <td className="px-2 py-1.5 text-gray-800">
                    {r.name}
                    {r.note && <span className="block text-[11px] text-gray-400">{r.note}</span>}
                  </td>
                  {has("quantity") && <td className="px-2 py-1.5 text-right tabular-nums">{r.quantity == null ? "—" : `${num(r.quantity)} ${r.unit ?? ""}`}</td>}
                  {has("rate") && <td className="px-2 py-1.5 text-right tabular-nums">{r.rate == null ? "—" : inr(r.rate)}</td>}
                  {has("tax") && <td className="px-2 py-1.5 text-right tabular-nums">{r.tax == null ? "—" : inr(r.tax)}</td>}
                  <td className="px-2 py-1.5 text-right font-medium tabular-nums">{r.amount == null ? "—" : inr(r.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
