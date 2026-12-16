/**
 * The "Sr. No." column of a staff list: the row's place in the list as it is shown (1, 2, 3 …), so
 * the last number is the number of people listed. It is not stored and is not an ID — sorting or
 * filtering numbers the rows again from 1.
 */
export const SR_NO_LABEL = "Sr. No.";

export function SrNoTh({ className = "px-3 py-2" }: { className?: string }) {
  return <th className={`w-14 whitespace-nowrap text-right font-medium ${className}`}>{SR_NO_LABEL}</th>;
}

export function SrNoTd({ n, className = "px-3 py-2" }: { n: number; className?: string }) {
  return <td className={`w-14 text-right tabular-nums text-gray-400 ${className}`}>{n}</td>;
}
