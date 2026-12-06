// Stampede Pass field weather (B65), for /weekend and the I-90 road page.
// Observation only; hides itself when the source is down or stale.

import { SS_TOKENS } from "@/lib/tokens";
import { getPassWeather } from "@/lib/weather";
import { getPasses } from "@/lib/wsdot";
import { passLine } from "@/lib/wsdot-passes-core";
import { Ts } from "@/components/Ts";

export async function PassWeather({ only }: { only?: string } = {}) {
  const [w, read] = await Promise.all([getPassWeather().catch(() => null), getPasses()]);
  const passes = read.passes.filter((p) => !only || p.road === only);
  if (!w && passes.length === 0) return null;
  return (
    <section
      data-testid="pass-weather"
      data-category={w?.category}
      data-wsdot={read.status}
      style={{ padding: "10px 12px", border: `1px solid ${SS_TOKENS.hairline2}`, borderRadius: 10, background: SS_TOKENS.bg1 }}
    >
      {passes.length > 0 && (
        <>
          <div className="ss-eyebrow" style={{ color: SS_TOKENS.fg1 }}>
            Mountain passes
          </div>
          <ul data-testid="pass-status" style={{ listStyle: "none", margin: "6px 0 10px", padding: 0 }}>
            {passes.map((p) => (
              <li
                key={p.id}
                data-status={p.status}
                style={{
                  fontSize: 13,
                  lineHeight: 1.5,
                  color: p.status === "closed" ? SS_TOKENS.alert : p.status === "restricted" ? SS_TOKENS.fg0 : SS_TOKENS.fg1,
                }}
              >
                {passLine(p)}
              </li>
            ))}
          </ul>
          <p style={{ margin: "0 0 10px", fontSize: 12, color: SS_TOKENS.fg1 }}>
            From WSDOT, checked <Ts ts={read.fetched_ms} style="time" />.
          </p>
        </>
      )}
      {w && (
        <>
          <div className="ss-eyebrow" style={{ color: SS_TOKENS.fg1 }}>
            I-90 · Stampede Pass weather
          </div>
          <p className="ss-mono" style={{ margin: "6px 0 0", fontSize: 13, color: SS_TOKENS.fg0 }}>
            {w.category} · {w.line}
          </p>
          <p style={{ margin: "4px 0 0", fontSize: 12.5, lineHeight: 1.5, color: SS_TOKENS.fg1 }}>
            {w.decoded} Observed <Ts ts={w.obs_ms} style="time" />, aviationweather.gov. Field weather, not road
            conditions.
          </p>
        </>
      )}
    </section>
  );
}
