import { test } from "node:test";
import assert from "node:assert/strict";
import { attachWhenReady } from "./map-attach";

type Handler = () => void;

function fakeMap() {
  const layers = new Set<string>();
  const sources = new Set<string>();
  const handlers = new Map<string, Set<Handler>>();
  let ready = false;
  const m = {
    getLayer: (id: string) => (layers.has(id) ? { id } : undefined),
    removeLayer: (id: string) => void layers.delete(id),
    getSource: (id: string) => (sources.has(id) ? { id } : undefined),
    removeSource: (id: string) => void sources.delete(id),
    addSource: (id: string) => {
      if (!ready) throw new Error("Style is not done loading");
      sources.add(id);
    },
    addLayer: (id: string, failOnce = false) => {
      if (!ready || failOnce) throw new Error("not ready");
      layers.add(id);
    },
    on: (ev: string, h: Handler) => {
      if (!handlers.has(ev)) handlers.set(ev, new Set());
      handlers.get(ev)!.add(h);
    },
    off: (ev: string, h: Handler) => void handlers.get(ev)?.delete(h),
    fire: (ev: string) => handlers.get(ev)?.forEach((h) => h()),
    setReady: (v: boolean) => (ready = v),
    layers,
    sources,
    handlerCount: () => [...handlers.values()].reduce((n, s) => n + s.size, 0),
  };
  return m;
}

test("retries on data until the style takes the layers, then stops adding", () => {
  const m = fakeMap();
  let attempts = 0;
  const stop = attachWhenReady(m as never, {
    done: () => !!m.getLayer("dots"),
    attach: () => {
      attempts++;
      m.addSource("src");
      m.addLayer("dots");
    },
    layers: ["dots"],
    sources: ["src"],
  });
  assert.equal(attempts, 1);
  m.fire("data");
  assert.equal(attempts, 2);
  assert.equal(m.layers.size, 0);
  m.setReady(true);
  m.fire("data");
  assert.ok(m.layers.has("dots"));
  m.fire("data");
  assert.equal(attempts, 3, "done() stops further attempts");
  stop();
  assert.equal(m.handlerCount(), 0);
});

test("a partial add is rolled back so the retry starts clean", () => {
  const m = fakeMap();
  m.setReady(true);
  let failLayer = true;
  attachWhenReady(m as never, {
    done: () => !!m.getLayer("dots"),
    attach: () => {
      m.addSource("src");
      m.addLayer("dots", failLayer);
    },
    layers: ["dots"],
    sources: ["src"],
  });
  assert.equal(m.sources.size, 0, "source added before the failing layer was removed");
  failLayer = false;
  m.fire("data");
  assert.ok(m.sources.has("src") && m.layers.has("dots"));
});
