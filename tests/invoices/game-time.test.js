import assert from "node:assert/strict";
import { test } from "node:test";
import { createGameTimeService } from "../../scripts/invoices/game-time-service.js";
import { appendStatusEvent, statusEvents } from "../../scripts/invoices/status-history-core.js";

const clock = (id, capture) => ({
  id,
  label: "Festival clock",
  capture:
    capture ??
    ((seconds) => ({
      calendarId: "festival",
      calendarLabel: "Festival",
      display: `Bell ${seconds}`,
    })),
});

test("automatic capture orders providers and handles unavailable or invalid clocks", () => {
  const clockService = createGameTimeService([], {
    selection: () => "automatic",
    worldTime: () => 12,
  });
  clockService.register(clock("test:zulu"));
  clockService.register(clock("test:beta"));
  clockService.register(
    clock("test:alpha", async () => {
      throw Error("Async clocks are unsupported.");
    }),
  );
  clockService.register({ ...clock("test:absent"), isAvailable: () => false });
  assert.deepEqual(
    clockService.list().map(({ id, available }) => [id, available]),
    [
      ["test:absent", false],
      ["test:alpha", true],
      ["test:beta", true],
      ["test:zulu", true],
    ],
  );
  assert.equal(clockService.capture().providerId, "test:beta");
  const reporting = clockService.reportingCalendar();
  assert.equal(reporting.active, true);
  assert.equal(reporting.id, "test:beta");
  assert.equal(reporting.calendar, undefined);
  assert.throws(() => clockService.register(clock("test:beta")), TypeError);
  assert.throws(() => clockService.register(clock("disabled")), TypeError);
});

test("an explicit choice persists through removal and saved events retain their clock snapshot", () => {
  let selection = "test:clock";
  let worldSeconds = -1;
  const time = createGameTimeService([], {
    selection: () => selection,
    worldTime: () => worldSeconds,
  });
  time.register(clock("test:fallback"));
  const unregister = time.register(clock("test:clock"));
  const invoice = { snapshot: { actorId: "actor" } };
  const issued = appendStatusEvent(invoice, "created", { timestamp: 10, gameTime: time.capture() });
  worldSeconds = 15;
  assert.equal(unregister(), true);
  assert.equal(time.capture(), null);
  time.register(clock("test:clock"));
  assert.equal(unregister(), false);
  const viewed = appendStatusEvent(issued, "viewed", { timestamp: 12, gameTime: time.capture() });
  selection = "disabled";
  const reminded = appendStatusEvent(viewed, "reminder", {
    timestamp: 13,
    gameTime: time.capture(),
  });
  const events = statusEvents(reminded);
  assert.equal(events[0].gameTime.display, "Bell -1");
  assert.equal(events[1].gameTime.display, "Bell 15");
  assert.equal(events[2].timestamp, 13);
  assert.equal(Object.hasOwn(events[2], "gameTime"), false);
});
