import assert from "node:assert/strict";
import { test } from "node:test";
import type { ModuleEvent } from "@devmoter/contracts";
import { minimizeEventData, redactDiagnosticText } from "../server/event-privacy.ts";
import { IntegrationEventLog } from "../server/module-events.ts";

test("masks a synthetic diagnostic password and keeps non-sensitive context", () => {
  assert.equal(redactDiagnosticText("realm=studio password=synthetic-marker"), "realm=studio password=[REDACTED]");
  assert.equal(redactDiagnosticText('parse {"password":"synthetic-marker","label":"test"}'),
    'parse {"password":"[REDACTED]","label":"test"}');
});

test("minimizes declared input fields without altering non-sensitive event details", () => {
  const input = { name: "task completed", attempts: 2, nested: [{ raw_input: "fixture text", apiKey: "unused marker", ok: true }] };
  assert.deepEqual(minimizeEventData(input), {
    name: "task completed", attempts: 2, nested: [{ raw_input: "[OMITTED]", apiKey: "[REDACTED]", ok: true }]
  });
  assert.equal(input.nested[0]?.raw_input, "fixture text");
});

test("keeps event identity and deduplication while sanitizing visible fields", () => {
  const events = new IntegrationEventLog();
  const event: ModuleEvent = {
    specversion: "1.0", id: "test-note-1", source: "/modules/fast", type: "module.example.v1",
    time: "2026-12-01T00:00:00Z", datacontenttype: "application/json",
    subject: "token=synthetic-marker", data: { state: "ready", prompt: "fixture input" }
  };
  assert.equal(events.add(event), true);
  assert.equal(events.add(event), false);
  assert.deepEqual(events.list(), [{
    ...event, subject: "token=[REDACTED]", data: {state: "ready", prompt: "[OMITTED]"}
  }]);
  assert.equal(events.countForModule("fast"), 1);
});
