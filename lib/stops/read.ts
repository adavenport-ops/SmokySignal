// Traffic stops (B60c): cached read for /api/stops. Every KV read
// goes through unstable_cache (see AGENTS.md).

import { unstable_cache } from "next/cache";
import { getRedis, cacheGet } from "../cache";
import { STOPS_KEY } from "../storage-keys";
import type { StopsDoc } from "./core";

export const getStops = unstable_cache(
  async (): Promise<StopsDoc | null> => {
    try {
      const r = await getRedis();
      const v = r ? await r.get<StopsDoc>(STOPS_KEY) : await cacheGet<StopsDoc>(STOPS_KEY);
      return v && Array.isArray(v.cells) ? v : null;
    } catch {
      return null;
    }
  },
  ["stops-v1"],
  { revalidate: 3600 },
);
