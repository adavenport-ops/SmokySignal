// Clock-format-neutral time display. Renders the 24-hour and 12-hour forms
// side by side; app/globals.css shows one based on html[data-hour12], which
// the root layout sets before first paint from the ss_time_format cookie.
// So a page that shows times no longer has to read the cookie, and can be
// static or ISR. No hooks: works in Server and Client Components alike.
//
// The 12-hour span carries `hidden`, so text extractors and crawlers that
// skip hidden content read one time, not two run together.

import { formatHour, formatTs, type FormatStyle } from "@/lib/time";

function Dual({ h24, h12 }: { h24: string; h12: string }) {
  if (h24 === h12) return <>{h24}</>;
  return (
    <>
      <span className="ss-t24">{h24}</span>
      <span className="ss-t12" hidden>
        {h12}
      </span>
    </>
  );
}

/** An instant, formatted like formatTs(ts, style) in the rider's clock. */
export function Ts({ ts, style }: { ts: number | null | undefined; style: FormatStyle }) {
  const h24 = formatTs(ts, style, { hour12: false });
  const h12 = formatTs(ts, style, { hour12: true });
  if (ts == null || Number.isNaN(ts)) return <>{h24}</>;
  return (
    <time dateTime={new Date(ts).toISOString()}>
      <Dual h24={h24} h12={h12} />
    </time>
  );
}

/** An hour of the day (0-23), like formatHour(h) in the rider's clock. */
export function Hour({ h }: { h: number }) {
  return <Dual h24={formatHour(h, false)} h12={formatHour(h, true)} />;
}
