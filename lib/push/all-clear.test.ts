import { test } from "node:test";
import assert from "node:assert";
import { allClearPayload, allClearTargets, dispatchAllClear, landingLooksReal, type AllClearDeps, type LandingArgs } from "./all-clear";
import type { PushRedis } from "./send";
import type { StoredSubscription } from "./store";
import type { TrackPoint } from "../track-point";
import type { Snapshot } from "../types";

const P256DH = Buffer.alloc(65, 4).toString("base64url");
const AUTH = Buffer.alloc(16, 7).toString("base64url");
function sub(id: string, extra: Partial<StoredSubscription["prefs"]> = {}): StoredSubscription {
  return {
    id,
    sub: { endpoint: `https://fcm.googleapis.com/fcm/send/${id}`, keys: { p256dh: P256DH, auth: AUTH } },
    prefs: { tier: "alert_only", zones: "any", quiet_start_h: 0, quiet_end_h: 0, tz: "UTC", allClear: true, ...extra },
    savedAt: 0,
  };
}
const pt = (ts: number, lat: number, lon: number, alt: number | null): TrackPoint =>
  ({ ts, lat, lon, alt, spd: null, trk: null }) as TrackPoint;

// Olympia field and a spot over open country well away from any field.
const FIELD = { lat: 46.9694, lon: -122.9025 };
const NOWHERE = { lat: 47.95, lon: -121.2 };

const LANDED: LandingArgs = { tail: "N305DK", role: "police", nickname: "Smokey 3", lat: FIELD.lat, lon: FIELD.lon, ts: 1_000_000 };
const air = (tail: string, airborne: boolean, role = "police", lat = 47.6, lon = -122.3) =>
  ({ tail, airborne, role, lat, lon }) as unknown as Snapshot["aircraft"][number];

test("landingLooksReal: near a field, or a real descent; lost contact mid-air is not", () => {
  assert.equal(landingLooksReal([pt(100, FIELD.lat, FIELD.lon, 800)]), true);
  const descent = [pt(0, NOWHERE.lat, NOWHERE.lon, 3000), pt(60, NOWHERE.lat, NOWHERE.lon, 2600), pt(120, NOWHERE.lat, NOWHERE.lon, 2200)];
  assert.equal(landingLooksReal(descent), true);
  const level = [pt(0, NOWHERE.lat, NOWHERE.lon, 3000), pt(60, NOWHERE.lat, NOWHERE.lon, 3050), pt(120, NOWHERE.lat, NOWHERE.lon, 2950)];
  assert.equal(landingLooksReal(level), false);
  assert.equal(landingLooksReal([]), false);
});

test("allClearTargets: opted in, followed the landed bird, nothing else followed is up", () => {
  const subs = [sub("on"), sub("off", { allClear: undefined }), sub("rescue-only", { missions: ["sar"] })];
  // Only the landed bird was up.
  assert.deepEqual(allClearTargets(subs, LANDED, { aircraft: [air("N305DK", false)] }).map((s) => s.id), ["on"]);
  // Another Smokey still up: nobody gets the all clear.
  assert.deepEqual(allClearTargets(subs, LANDED, { aircraft: [air("N305DK", false), air("N2446X", true)] }), []);
  // A rescue ship still up does not block a Smokey-only rider.
  assert.deepEqual(allClearTargets(subs, LANDED, { aircraft: [air("N790RJ", true, "sar")] }).map((s) => s.id), ["on"]);
});

test("allClearPayload replaces the takeoff alert by tag", () => {
  const p = JSON.parse(allClearPayload(LANDED));
  assert.equal(p.tag, "smokey-N305DK");
  assert.equal(p.title, "All clear · nothing up");
  assert.match(p.body, /^Smokey 3 is down/);
  assert.doesNotMatch(p.body + p.title, /police|cop|!/i);
});

class MemRedis implements PushRedis {
  store = new Map<string, string>();
  async set(k: string, v: string, o: { nx: true; ex: number }) { if (o.nx && this.store.has(k)) return null; this.store.set(k, v); return "OK"; }
  async del(k: string) { return this.store.delete(k) ? 1 : 0; }
  async incr() { return 1; }
  async expire() { return 1; }
}

function deps(points: TrackPoint[], subs: StoredSubscription[]) {
  const sent: string[] = [];
  const d: AllClearDeps = {
    getRedis: async () => new MemRedis(),
    listSubscriptions: async () => subs,
    removeSubscription: async () => {},
    sendNotification: async (_s, payload) => { sent.push(String(payload)); return {}; },
    tracksFor: async () => points,
  };
  return { d, sent };
}

test("dispatchAllClear sends on a real landing and stays silent on lost contact", async () => {
  const curr = { aircraft: [air("N305DK", false)] };
  const ok = deps([pt(100, FIELD.lat, FIELD.lon, 600)], [sub("a")]);
  assert.equal((await dispatchAllClear(LANDED, curr, ok.d, { skipVapidCheck: true })).sent, 1);
  const lost = deps([pt(0, NOWHERE.lat, NOWHERE.lon, 3000), pt(120, NOWHERE.lat, NOWHERE.lon, 3000)], [sub("a")]);
  const r = await dispatchAllClear({ ...LANDED, ...NOWHERE }, curr, lost.d, { skipVapidCheck: true });
  assert.equal(r.reason, "not_a_landing");
  assert.equal(lost.sent.length, 0);
});
