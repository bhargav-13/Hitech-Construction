"use client";

import {
  BadgeIndianRupee,
  CalendarClock,
  Check,
  FileClock,
  Hourglass,
  Landmark,
  LineChart,
  ShieldCheck,
  SlidersHorizontal,
  Truck,
  Vault,
  type LucideIcon,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useLanguage } from "@/lib/i18n/language";
import { BANKS, BANK_FEATURE, UPCOMING, type Upcoming } from "@/lib/guide/upcoming";

const ICONS: Record<Upcoming["key"], LucideIcon> = {
  bank: Landmark,
  dcr: BadgeIndianRupee,
  limits: SlidersHorizontal,
  tax: FileClock,
  gst: ShieldCheck,
  price: LineChart,
  ageing: Hourglass,
  vehicle: Truck,
  retention: Vault,
};

/** What is being added next. */
export default function ComingSoonPage() {
  const lang = useLanguage((s) => s.lang);
  return (
    <AppShell title="Coming Soon">
      <div data-no-i18n className="space-y-8">
        <section className="overflow-hidden rounded-xl bg-navy text-white">
          <div className="grid items-center gap-8 p-6 sm:p-9 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 px-3 py-1 text-xs font-semibold text-amber-300">
                <CalendarClock size={13} /> {lang === "hi" ? "जल्द आ रहा है" : "Coming soon"}
              </span>
              <h2 className="mt-4 text-2xl leading-tight font-semibold tracking-tight text-balance sm:text-3xl">{BANK_FEATURE.title[lang]}</h2>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-300">{BANK_FEATURE.body[lang]}</p>
              <ul className="mt-5 grid gap-x-6 gap-y-2 sm:grid-cols-2">
                {BANK_FEATURE.points.map((p) => (
                  <li key={p.en} className="flex items-start gap-2 text-sm text-slate-200">
                    <Check size={16} className="mt-0.5 flex-shrink-0 text-sidebar-active" /> {p[lang]}
                  </li>
                ))}
              </ul>
              <div className="mt-6 flex flex-wrap items-center gap-2 text-xs text-slate-300">
                <span>{lang === "hi" ? "इन बैंकों के लिए योजना:" : "Planned for:"}</span>
                {BANKS.map((name) => (
                  <span key={name} className="rounded-md bg-white/10 px-2.5 py-1 font-medium text-white">
                    {name}
                  </span>
                ))}
              </div>
            </div>
            <PayPreview />
          </div>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-gray-900">{lang === "hi" ? "इसके बाद" : "Also on the way"}</h2>
          <ul className="mt-4 grid gap-x-10 gap-y-6 rounded-xl border border-gray-200 bg-white p-6 md:grid-cols-2">
            {UPCOMING.map((u) => {
              const Icon = ICONS[u.key];
              return (
                <li key={u.key} className="flex gap-4">
                  <Icon size={22} className="mt-0.5 flex-shrink-0 text-brand-accent" />
                  <div>
                    <h3 className="text-sm font-semibold text-gray-900">{u.title[lang]}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-gray-600">{u.body[lang]}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </AppShell>
  );
}

/** A drawing of the approved payment on its way to the vendor. Not a working form. */
function PayPreview() {
  const lang = useLanguage((s) => s.lang);
  const rows = [
    { en: "Approved by Project Manager", hi: "प्रोजेक्ट मैनेजर ने मंज़ूर किया" },
    { en: "Approved by HO Admin", hi: "HO एडमिन ने मंज़ूर किया" },
    { en: "Paid from your bank", hi: "आपके बैंक से पेमेंट हुआ" },
  ];
  return (
    <div aria-hidden className="rounded-xl bg-white p-5 text-gray-900">
      <div className="text-xs text-gray-500">{lang === "hi" ? "सीमेंट सप्लायर को" : "To your cement supplier"}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">₹1,25,000</div>
      <ol className="mt-4 space-y-3">
        {rows.map((r, i) => (
          <li key={r.en} className="flex items-center gap-2.5 text-sm text-gray-700">
            <span className="pay-tick flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white" style={{ animationDelay: `${i * 0.9}s` }}>
              <Check size={12} strokeWidth={3} />
            </span>
            {r[lang]}
          </li>
        ))}
      </ol>
      <div className="mt-5 overflow-hidden rounded-full bg-slate-100">
        <div className="pay-bar h-1.5 rounded-full bg-emerald-500" />
      </div>
      <div className="mt-2 text-xs text-gray-400">{lang === "hi" ? "नमूना" : "Sample"}</div>
    </div>
  );
}
