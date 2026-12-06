import { test } from "node:test";
import assert from "node:assert/strict";
import { alertDistanceNm, alertLine, roadLabel, nearestAlert, openAlerts, type RawAlert } from "./wsdot-alerts-core";

const NOW = 1_765_000_000_000;
const ms = (t: number) => `/Date(${t}-0800)/`;

// Recorded shape, values made up: a collision on I-5 near Lacey.
const collision: RawAlert = {
  AlertID: 501,
  EventCategory: "Collision",
  EventStatus: "Open",
  HeadlineDescription: "Collision blocking the right lane",
  StartTime: ms(NOW - 20 * 60_000),
  EndTime: null,
  StartRoadwayLocation: { RoadName: "005", MilePost: 110.4, Latitude: 47.04, Longitude: -122.82, Direction: "Northbound" },
  EndRoadwayLocation: { Latitude: 0, Longitude: 0 },
};
const ended: RawAlert = { ...collision, AlertID: 502, EndTime: ms(NOW - 60_000) };
const future: RawAlert = { ...collision, AlertID: 503, StartTime: ms(NOW + 3_600_000) };
const closedStatus: RawAlert = { ...collision, AlertID: 504, EventStatus: "Closed" };
const work: RawAlert = {
  AlertID: 600,
  EventCategory: "Maintenance",
  StartRoadwayLocation: { RoadName: "I-90", MilePost: 52, Latitude: 47.40, Longitude: -121.40 },
  EndRoadwayLocation: { RoadName: "I-90", MilePost: 60, Latitude: 47.40, Longitude: -121.20 },
};

test("only open alerts with a location survive", () => {
  const list = openAlerts([collision, ended, future, closedStatus, work, { AlertID: 9 }], NOW);
  assert.deepEqual(list.map((a) => a.id), [501, 600]);
  assert.equal(list[0]!.end, null);
});

test("near within 1 nm of the start point or along the segment", () => {
  const list = openAlerts([collision, work], NOW);
  assert.equal(nearestAlert({ lat: 47.045, lon: -122.82 }, list)?.id, 501);
  assert.equal(nearestAlert({ lat: 47.1, lon: -122.82 }, list), null);
  // Middle of the I-90 work zone, slightly north.
  const mid = { lat: 47.41, lon: -121.30 };
  assert.ok(alertDistanceNm(mid, list[1]!) < 1);
  assert.equal(nearestAlert(mid, list)?.id, 600);
});

test("line says near, never because", () => {
  const [c, w] = openAlerts([collision, work], NOW);
  assert.equal(alertLine(c!), "Near a reported collision on I-5 at milepost 110, per WSDOT.");
  assert.equal(alertLine(w!), "Near a reported maintenance crew on I-90 at milepost 52, per WSDOT.");
  assert.doesNotMatch(alertLine(c!), /because/i);
});

test("road labels", () => {
  assert.equal(roadLabel("005"), "I-5");
  assert.equal(roadLabel("002"), "US 2");
  assert.equal(roadLabel("512"), "SR 512");
  assert.equal(roadLabel("I-90"), "I-90");
});
