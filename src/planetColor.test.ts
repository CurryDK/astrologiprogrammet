import { describe, expect, it } from "vitest";
import { readableInk, wheelBodyColor } from "./planetColor";
import { DEFAULT_SETTINGS, settingsFromStored } from "./settings";

const bySign = { ...DEFAULT_SETTINGS, wheel: { ...DEFAULT_SETTINGS.wheel, planetColors: "sign" as const } };

describe("planet colours in the wheel", () => {
  it("uses the planet's own colour by default", () => {
    expect(wheelBodyColor(DEFAULT_SETTINGS, "mars", 100)).toBe(DEFAULT_SETTINGS.colors.bodies.mars);
  });

  it("follows the element of the sign when chosen", () => {
    const { elements } = DEFAULT_SETTINGS.colors;
    expect(wheelBodyColor(bySign, "mars", 5)).toBe(readableInk(elements.fire));
    expect(wheelBodyColor(bySign, "mars", 35)).toBe(readableInk(elements.earth));
    expect(wheelBodyColor(bySign, "mars", 65)).toBe(readableInk(elements.air));
    expect(wheelBodyColor(bySign, "mars", 359.9)).toBe(readableInk(elements.water));
  });

  it("darkens a pale colour and keeps its hue", () => {
    const ink = readableInk("#cfe3f5");
    const [r, g, b] = [1, 3, 5].map((start) => parseInt(ink.slice(start, start + 2), 16));
    expect(b).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(r);
    expect((Math.max(r, g, b) + Math.min(r, g, b)) / 510).toBeLessThan(0.4);
  });

  it("leaves a dark colour alone and handles grey", () => {
    expect(readableInk("#203040")).toBe("#203040");
    expect(readableInk("#eeeeee")).toBe("#616161");
  });

  it("drops a stored choice it does not know", () => {
    expect(settingsFromStored({ wheel: { planetColors: "x" } }).wheel.planetColors).toBe("own");
    expect(settingsFromStored({ wheel: { planetColors: "sign" } }).wheel.planetColors).toBe("sign");
  });
});
