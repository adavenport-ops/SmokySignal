// /mcp — public read-only MCP server (B47 slice 1). Streamable HTTP via
// mcp-handler, stateless: every request stands alone, nothing is kept.
// Tools live in lib/mcp/tools.ts. Setup notes for clients: docs/mcp.md.
//
// Rate limited per IP (bucket "mcp" in lib/rate-limit.ts). No auth, no
// writes. Request bodies are never logged: what_flew_over carries a point.

import { createMcpHandler } from "mcp-handler";
import { hasKv } from "@/lib/cache";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getRegistry } from "@/lib/registry";
import { getSnapshot } from "@/lib/snapshot";
import { loadSeen } from "@/lib/seen";
import { buildTools } from "@/lib/mcp/tools";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

const tools = buildTools({
  getSnapshot: () => getSnapshot().catch(() => null),
  getRegistry,
  loadSeen: hasKv() ? (q) => loadSeen(q) : null,
  now: () => Date.now(),
});

const handler = createMcpHandler(
  (server) => {
    for (const t of tools) {
      server.registerTool(t.name, t.config, (args: Record<string, unknown>) => t.handler(args ?? {}));
    }
  },
  {
    serverInfo: { name: "SmokySignal", version: "1.0.0" },
    instructions:
      "Live and historical positions of Washington State Patrol, sheriff and other government aircraft over Washington, from public ADS-B. Read-only. Link the url in each result.",
  },
);

async function guarded(req: Request): Promise<Response> {
  const limited = await enforceRateLimit(req, "mcp");
  if (limited) return limited;
  return handler(req);
}

export { guarded as GET, guarded as POST, guarded as DELETE };
