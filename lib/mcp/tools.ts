// Public read-only MCP tools (B47, slice 1). Served at /mcp by
// app/mcp/route.ts through mcp-handler (Streamable HTTP, stateless).
//
// Three tools, no writes, no auth, no rider data kept:
//   status          is Smokey up right now
//   aircraft        what is airborne now, by name, mission and area
//   what_flew_over  registry aircraft near a point around a time (the
//                   same read as /seen; the point is used once, rounded
//                   to 2 decimals, never logged or stored)
// Every result carries the canonical page URL so a client can link back.
//
// Handlers take their I/O as deps so lib/mcp/tools.test.ts can run them
// against fixtures.

import { z } from "zod";
import { beaconFromSnapshot, formatBeaconSpeech, isFeedStale, type BeaconStatus } from "../beacon";
import { areaName } from "../places";
import { missionLabel } from "../role-display";
import { countsAsSmokey } from "../mission";
import { parseSeenQuery } from "../seen-core";
import { RADIUS_MI_CHOICES, WINDOW_CHOICES, isoMinute, miToNm, seenPageHref, type SeenBody } from "../seen-view";
import { SITE_URL } from "../seo/site";
import { formatTs, formatTsBare } from "../time";
import type { Aircraft, FleetEntry, Snapshot } from "../types";

export type McpDeps = {
  getSnapshot: () => Promise<Snapshot | null>;
  getRegistry: () => Promise<FleetEntry[]>;
  /** Runs the /seen read; null when the store is not configured. */
  loadSeen: ((q: NonNullable<ReturnType<typeof okQuery>>) => Promise<{ ok: true; body: SeenBody } | { ok: false }>) | null;
  now: () => number;
};

type ToolResult = {
  content: { type: "text"; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

export type ToolDef = {
  name: string;
  config: {
    title: string;
    description: string;
    inputSchema: z.ZodObject<z.ZodRawShape>;
    annotations: { readOnlyHint: true; openWorldHint: false };
  };
  handler: (args: Record<string, unknown>) => Promise<ToolResult>;
};

export const url = (path: string) => `${SITE_URL}${path}`;

function text(t: string, structured: Record<string, unknown>): ToolResult {
  return { content: [{ type: "text", text: t }], structuredContent: structured };
}

function fail(t: string): ToolResult {
  return { content: [{ type: "text", text: t }], isError: true };
}

// ─── status ──────────────────────────────────────────────────────────

export function statusText(b: BeaconStatus): string {
  const line = formatBeaconSpeech(b).trim();
  const read = b.fetched_at != null ? ` Last read ${formatTs(b.fetched_at, "time")}.` : "";
  return `${line}${read} Live: ${url("/")}`;
}

// ─── aircraft ────────────────────────────────────────────────────────

export type AircraftRow = {
  tail: string;
  name: string;
  mission: string;
  operator: string;
  counts_as_smokey: boolean;
  area: string | null;
  altitude_ft: number | null;
  aloft_min: number | null;
  url: string;
};

export function aircraftRows(snap: Snapshot, airborneOnly: boolean): AircraftRow[] {
  return snap.aircraft
    .filter((a) => !airborneOnly || a.airborne)
    .map((a: Aircraft) => ({
      tail: a.tail,
      name: a.nickname ?? a.tail,
      mission: missionLabel(a.role),
      operator: a.operator,
      counts_as_smokey: a.airborne && countsAsSmokey({ role: a.role, scope: a.scope, lat: a.lat, lon: a.lon }),
      area: a.airborne && typeof a.lat === "number" && typeof a.lon === "number" ? areaName(a.lat, a.lon) : null,
      altitude_ft: a.airborne && typeof a.altitude_ft === "number" ? Math.round(a.altitude_ft) : null,
      aloft_min: a.airborne && typeof a.time_aloft_min === "number" ? a.time_aloft_min : null,
      url: url(`/plane/${a.tail}`),
    }))
    .sort((x, y) => Number(y.counts_as_smokey) - Number(x.counts_as_smokey) || x.tail.localeCompare(y.tail));
}

export function aircraftText(rows: AircraftRow[], airborneOnly: boolean): string {
  if (rows.length === 0) return `Nothing up over Washington on the last read. Radar: ${url("/radar")}`;
  const lines = rows.map((r) => {
    const where = r.area ? ` near ${r.area}` : "";
    const alt = r.altitude_ft != null ? `, ${r.altitude_ft.toLocaleString("en-US")} ft` : "";
    return `- ${r.name} (${r.tail}), ${r.mission}, ${r.operator}${where}${alt}. ${r.url}`;
  });
  const head = airborneOnly ? `${rows.length} up now:` : `${rows.length} aircraft:`;
  return `${head}\n${lines.join("\n")}\nRadar: ${url("/radar")}`;
}

// ─── what flew over ──────────────────────────────────────────────────

function okQuery(params: URLSearchParams, now: number) {
  const r = parseSeenQuery(params, now);
  return r.ok ? r.query : null;
}

export function seenParams(args: { lat: number; lon: number; when?: string; window_min?: number; radius_mi?: number }, now: number): URLSearchParams {
  const t = args.when ? Date.parse(args.when) : now;
  return new URLSearchParams({
    lat: (Math.round(args.lat * 100) / 100).toFixed(2),
    lon: (Math.round(args.lon * 100) / 100).toFixed(2),
    t: isoMinute(Number.isFinite(t) ? t : now),
    window_min: String(args.window_min ?? 30),
    radius_nm: miToNm(args.radius_mi ?? 5).toFixed(2),
  });
}

export function seenPageUrl(lat: number, lon: number, tMs: number, w: number, r: number): string {
  return url(
    seenPageHref({
      lat,
      lon,
      place: null,
      date: formatTs(tMs, "date"),
      time: formatTsBare(tMs, "time"),
      w: w as never,
      r: r as never,
    }),
  );
}

export function seenText(body: SeenBody, pageUrl: string): string {
  const where = body.area ? `near ${body.area}` : "at that point";
  const when = `${formatTs(Date.parse(body.query.t), "date")} ${formatTs(Date.parse(body.query.t), "time")}`;
  const span = `within ${body.query.radius_mi} mi ${where}, ${body.query.window_min} min either side of ${when}`;
  if (body.data.status === "before_data") return `No record that far back. History starts ${body.data.earliest}. ${pageUrl}`;
  if (body.data.status === "future") return `That time has not happened yet. ${pageUrl}`;
  if (body.aircraft.length === 0) return `No tracked aircraft ${span}. ${pageUrl}`;
  const lines = body.aircraft.map((a) => {
    const at = formatTs(a.closest.ts, "time");
    const pattern = a.pattern.working ? `, working a pattern${a.pattern.over ? ` over ${a.pattern.over}` : ""}` : "";
    const flight = a.flight ? ` ${url(a.flight.href)}` : ` ${url(`/plane/${a.tail}`)}`;
    return `- ${a.name} (${a.tail}), ${a.mission_label}: closest ${a.closest.distance_mi.toFixed(1)} mi ${a.closest.direction} at ${at}${pattern}.${flight}`;
  });
  return `${body.aircraft.length} aircraft ${span}:\n${lines.join("\n")}\n${pageUrl}`;
}

// ─── definitions ─────────────────────────────────────────────────────

const RO = { readOnlyHint: true, openWorldHint: false } as const;

export function buildTools(deps: McpDeps): ToolDef[] {
  return [
    {
      name: "status",
      config: {
        title: "Is Smokey up",
        description:
          "Whether a Washington State Patrol or sheriff aircraft (Smokey) is airborne over Washington right now, with how many and when the last read was. Live data from public ADS-B.",
        inputSchema: z.object({}),
        annotations: RO,
      },
      handler: async () => {
        const [snap, fleet] = await Promise.all([deps.getSnapshot(), deps.getRegistry()]);
        const b = beaconFromSnapshot(snap, new Map(fleet.map((f) => [f.tail, f])), deps.now());
        return text(statusText(b), {
          state: b.state,
          count: b.count,
          last_read: b.fetched_at == null ? null : new Date(b.fetched_at).toISOString(),
          url: url("/"),
        });
      },
    },
    {
      name: "aircraft",
      config: {
        title: "Aircraft up now",
        description:
          "Tracked government aircraft over Washington: name, tail, mission (Smokey, Search & Rescue, Wildfire...), operator, the nearest town and altitude. Airborne only unless airborne_only is false.",
        inputSchema: z.object({
          airborne_only: z.boolean().optional().describe("Default true. False lists the whole tracked fleet."),
        }),
        annotations: RO,
      },
      handler: async (args) => {
        const snap = await deps.getSnapshot();
        if (!snap) return fail(`No read yet. Try again shortly. ${url("/")}`);
        const airborneOnly = args.airborne_only !== false;
        const rows = aircraftRows(snap, airborneOnly);
        const stale = isFeedStale(snap, deps.now());
        const body = aircraftText(rows, airborneOnly);
        return text(stale ? `The feed is quiet; this is the last good read, not live. ${body}` : body, {
          stale,
          aircraft: rows,
          url: url("/radar"),
        });
      },
    },
    {
      name: "what_flew_over",
      config: {
        title: "What flew over",
        description:
          "Which tracked aircraft passed near a point in Washington around a time: closest distance, direction, time and whether it was circling. The point is rounded to about 1 km and not stored. History starts 2026-10-14.",
        inputSchema: z.object({
          lat: z.number().min(45).max(49.5).describe("Latitude of the place, decimal degrees."),
          lon: z.number().min(-125).max(-116.5).describe("Longitude of the place, decimal degrees."),
          when: z
            .string()
            .optional()
            .describe("ISO 8601 time with a zone, e.g. 2026-12-03T14:30:00-08:00. Default now."),
          window_min: z
            .union(WINDOW_CHOICES.map((w) => z.literal(w)) as unknown as [z.ZodLiteral<15>, z.ZodLiteral<30>, z.ZodLiteral<60>])
            .optional()
            .describe("Minutes either side of the time: 15, 30 or 60. Default 30."),
          radius_mi: z
            .union(RADIUS_MI_CHOICES.map((r) => z.literal(r)) as unknown as [z.ZodLiteral<3>, z.ZodLiteral<5>, z.ZodLiteral<10>])
            .optional()
            .describe("Search radius in miles: 3, 5 or 10. Default 5."),
        }),
        annotations: RO,
      },
      handler: async (args) => {
        const a = args as { lat: number; lon: number; when?: string; window_min?: number; radius_mi?: number };
        if (a.when != null && !Number.isFinite(Date.parse(a.when))) return fail("when must be an ISO 8601 time with a zone.");
        const now = deps.now();
        const q = okQuery(seenParams(a, now), now);
        if (!q) return fail("That point or time is out of range. Washington only, from 2026-10-14 to now.");
        if (!deps.loadSeen) return fail(`History is not available right now. ${url("/seen")}`);
        const page = seenPageUrl(q.lat, q.lon, q.tMs, q.windowMin, a.radius_mi ?? 5);
        const r = await deps.loadSeen(q);
        if (!r.ok) return fail(`That window is too large to read. Narrow it. ${page}`);
        return text(seenText(r.body, page), {
          area: r.body.area,
          status: r.body.data.status,
          aircraft: r.body.aircraft.map((x) => ({
            tail: x.tail,
            name: x.name,
            mission: x.mission_label,
            closest_mi: x.closest.distance_mi,
            direction: x.closest.direction,
            closest_at: new Date(x.closest.ts).toISOString(),
            working_pattern: x.pattern.working,
            url: x.flight ? url(x.flight.href) : url(`/plane/${x.tail}`),
          })),
          url: page,
        });
      },
    },
  ];
}
