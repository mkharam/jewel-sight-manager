import { describe, expect, it } from "vitest";
import { groupPushes, pushesBefore, type LogPush } from "./promoPushes";

const push = (o: Partial<LogPush>): LogPush => ({ id: "1", templateId: 908119, cardId: null, message: "عرض", status: "processed", sentAmount: 5, deliveredAmount: 5, scheduledAt: "2026-12-23T09:00:00+00:00", ...o });
const cust = { serial: "111-222-333", inst: "2026-12-20T10:00:00+00:00", sold_at: "2026-12-23T12:00:00+00:00" };

describe("pushesBefore", () => {
  it("counts a broadcast only when the card was installed before it and the sale came after", () => {
    expect(pushesBefore([push({})], cust, 908119)).toHaveLength(1);
    expect(pushesBefore([push({})], { ...cust, inst: "2026-12-23T10:00:00+00:00" }, 908119)).toHaveLength(0);
    expect(pushesBefore([push({})], { ...cust, inst: null }, 908119)).toHaveLength(0);
    expect(pushesBefore([push({ scheduledAt: "2026-12-23T18:30:00+00:00" })], cust, 908119)).toHaveLength(0);
  });
  it("ignores other templates, other cards and unsent pushes", () => {
    expect(pushesBefore([push({ templateId: 908120 }), push({ cardId: "999" }), push({ status: "new" }), push({ sentAmount: 0 })], cust, 908119)).toHaveLength(0);
    expect(pushesBefore([push({ cardId: "111-222-333", sentAmount: 1 })], cust, 908119)).toHaveLength(1);
  });
});

it("groups automatic pushes by message", () => {
  const g = groupPushes([push({}), push({ cardId: "1", message: "أهلا" }), push({ cardId: "2", message: "أهلا", status: "new" })]);
  expect(g.broadcasts).toHaveLength(1);
  expect(g.automatic).toEqual([{ message: "أهلا", n: 2, waiting: 1 }]);
});
