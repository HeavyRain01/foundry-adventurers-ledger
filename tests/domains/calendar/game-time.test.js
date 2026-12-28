import { realCalendar } from "../../../scripts/infrastructure/foundry/calendar/real-calendar.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createGameTimeService } from "../../../scripts/domains/calendar/game-time-service.js";
import {
  appendStatusEvent,
  statusEvents,
} from "../../../scripts/domains/transactions/invoices/status-history-core.js";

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

test("a registered reporting adapter follows the selected clock and unregisters cleanly", () => {
  const calendar = realCalendar("en");
  let selection = "test:calendar";
  const service = createGameTimeService([], { selection: () => selection, worldTime: () => 0 });
  const remove = service.register({
    id: selection,
    label: "Test calendar",
    capture: () => ({ calendarId: "test", calendarLabel: "Test", display: "Day one" }),
    reportingCalendar: () => calendar,
  });

  assert.equal(service.reportingCalendar().calendar, calendar);

  const saved = service.capture();

  selection = "disabled";
  assert.equal(service.historyCalendar(saved), calendar);
  assert.equal(service.historyCalendar({ ...saved, calendarId: "other" }), undefined);
  assert.equal(service.historyCalendar({ ...saved, providerId: "other:clock" }), undefined);
  selection = "automatic";
  assert.equal(service.reportingCalendar().id, "test:calendar");
  remove();
  assert.equal(service.historyCalendar(saved), undefined);
  selection = "test:calendar";
  assert.deepEqual(service.reportingCalendar(), { id: selection });
});

test("report fallback, event capture and scheduling require different capabilities", () => {
  let choice = "automatic";
  const native = realCalendar("en");
  const time = createGameTimeService([], {
    worldTime: () => 0,
    selection: () => choice,
    realCalendar: () => native,
  });

  assert.equal(time.reportClock().available, true);
  assert.equal(time.scheduleCalendar(), null);
  time.register(clock("test:capture"));
  assert.equal(time.capture().worldSeconds, 0);
  assert.equal(time.reportClock().available, false);
  assert.equal(time.scheduleCalendar(), null);
  choice = "disabled";
  assert.equal(time.reportClock().available, true);
  assert.equal(time.capture(), null);
  choice = "test:missing";
  assert.equal(time.reportClock().available, false);
  assert.equal(time.scheduleCalendar(), null);
});

test("live schedule keys exclude display labels and require minute support", () => {
  const calendar = { ...realCalendar("en"), identity: "moon", label: "Moon" };
  const time = createGameTimeService([], { selection: () => "test:clock", worldTime: () => 0 });

  time.register({ ...clock("test:clock"), reportingCalendar: () => calendar });
  assert.equal(time.reportClock().identity, "test:clock:moon:Moon");
  assert.equal(time.scheduleCalendar().key, '["test:clock","moon"]');
  calendar.label = "Lune";
  assert.equal(time.reportClock().identity, "test:clock:moon:Lune");
  assert.equal(time.scheduleCalendar().key, '["test:clock","moon"]');
  calendar.clock = { minute: 0 };
  assert.equal(time.scheduleCalendar(), null);
  assert.equal(time.reportClock().available, true);
});
