// Stampede Pass field weather (B65), for /weekend and the I-90 road page.
// Observation only; hides itself when the source is down or stale.

import { SS_TOKENS } from "@/lib/tokens";
import { getPassWeather } from "@/lib/weather";
import { Ts } from "@/components/Ts";

export async function PassWeather() {
  const w = await getPassWeather().catch(() => null);
  if (!w) return null;
  return (
    <section
      data-testid="pass-weather"
      data-category={w.category}
      style={{ padding: "10px 12px", border: `1px solid ${SS_TOKENS.hairline2}`, borderRadius: 10, background: SS_TOKENS.bg1 }}
    >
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
    </section>
  );
}
