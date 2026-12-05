// Home state picker for the /settings Display section (B34a). Server
// component: a plain form, the server action sets the ss_home_state
// cookie. Washington is the only state with data; the rest show as "not
// lit yet" and cannot be picked, so the choice never points at an empty
// sky (lib/states.ts parseHomeState enforces the same on the server).

import { SS_TOKENS } from "@/lib/tokens";
import { STATES, STATE_CODES, type StateCode } from "@/lib/states";
import { setHomeStateAction } from "@/app/(tabs)/settings/alerts/actions";

export function HomeStateSetting({ current }: { current: StateCode }) {
  return (
    <section
      id="home-state"
      data-testid="home-state-setting"
      data-current={current}
      style={{
        background: SS_TOKENS.bg1,
        border: `.5px solid ${SS_TOKENS.hairline2}`,
        borderRadius: 12,
        padding: "16px 18px",
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      <div>
        <h2 style={{ fontSize: 16, fontWeight: 600, color: SS_TOKENS.fg0, margin: 0 }}>Home state</h2>
        <p style={{ fontSize: 13, color: SS_TOKENS.fg1, lineHeight: 1.5, marginTop: 4, marginBottom: 0 }}>
          Washington is the only state lit, for now. Tell us your home state and the app will open on it as more come
          online.
        </p>
      </div>
      <form action={setHomeStateAction} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {STATE_CODES.map((code) => {
          const s = STATES[code];
          const active = s.populated && current === code;
          return (
            <button
              key={code}
              type="submit"
              name="state"
              value={code}
              disabled={!s.populated}
              aria-pressed={active}
              data-state={code}
              style={{
                flex: 1,
                minWidth: 140,
                minHeight: 44,
                padding: "12px 14px",
                borderRadius: 12,
                border: active ? `1px solid ${SS_TOKENS.fg0}` : `.5px solid ${SS_TOKENS.hairline2}`,
                background: active ? SS_TOKENS.bg2 : SS_TOKENS.bg1,
                color: s.populated ? SS_TOKENS.fg0 : SS_TOKENS.fg2,
                cursor: s.populated ? "pointer" : "not-allowed",
                textAlign: "left",
                display: "flex",
                flexDirection: "column",
                gap: 4,
              }}
            >
              <span className="ss-mono" style={{ fontSize: 12, letterSpacing: ".06em", fontWeight: 700 }}>
                {s.name}
              </span>
              <span className="ss-mono" style={{ fontSize: 12, color: SS_TOKENS.fg1 }}>
                {s.populated ? (active ? "Home" : "Live") : "Not lit yet"}
              </span>
            </button>
          );
        })}
      </form>
    </section>
  );
}
