import { describe, expect, it } from "vitest";
import { buildFeedback, keptText, viewLabel } from "./feedback";
import type { ChartRecord } from "./astro";

const around = {
  id: "3f2b8c1e-0a4d-4e6f-9b7a-1c2d3e4f5a6b",
  version: "0.12.0",
  view: "Live Chart",
  settings: { transitOrb: 7 },
  userAgent: "Mozilla/5.0 (Windows NT 10.0)",
  windowSize: "1400 × 900",
  now: new Date("2026-12-02T10:00:00Z"),
};
const chart = { id: 3, name: "Anna", birthDate: "1962-02-04" } as ChartRecord;

describe("feedback", () => {
  it("names the screen as the menus do", () => {
    expect(viewLabel({ name: "live" })).toBe("Live Chart");
    expect(viewLabel({ name: "report", kind: "yearLord" })).toBe("Årshersker");
    expect(viewLabel({ name: "synodic" })).toBe("Planetcyklusser");
  });

  it("adds what the program knows to what the user wrote", () => {
    const feedback = buildFeedback({ kind: "bug", message: "  Månen står forkert \n", screenshot: "aGVq", chart }, around);
    expect(feedback.message).toBe("Månen står forkert");
    expect(feedback.context.version).toBe("0.12.0");
    expect(feedback.context.visning).toBe("Live Chart");
    expect(feedback.context.tidspunkt).toBe("2026-12-02T10:00:00.000Z");
    expect(JSON.parse(feedback.settings!)).toEqual({ transitOrb: 7 });
    expect(JSON.parse(feedback.chart!).name).toBe("Anna");
    expect(feedback.screenshot).toBe("aGVq");
  });

  it("tells a refusal by the receiver from a missing connection", () => {
    expect(keptText({ kind: "unreachable", detail: "dns error" }).message).toContain("forbindelse");
    expect(keptText({ kind: "unreachable", detail: "dns error" }).detail).toBe("dns error");
    const refused = keptText({ kind: "refused", detail: 401 });
    expect(refused.message).not.toContain("forbindelse");
    expect(refused.detail).toBe("Modtageren svarede 401");
  });

  it("leaves out the chart and the picture when they are unticked", () => {
    const feedback = buildFeedback({ kind: "wish", message: "x", screenshot: null, chart: null }, around);
    expect(feedback.chart).toBeNull();
    expect(feedback.screenshot).toBeNull();
  });
});
