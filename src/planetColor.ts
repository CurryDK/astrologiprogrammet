// The colour a body is drawn in inside the wheel: its own, or that of the
// element of the sign it stands in (feedback 14). A display choice only.

import { SIGNS, elementOf, type Body } from "./astro";
import type { Settings } from "./settings";

/** The lightest a sign colour may be as ink, so it can be read on white. */
const MAX_LIGHTNESS = 0.38;

/**
 * The hue of a `#rrggbb` colour, dark enough for text and thin lines: the
 * colours of the zodiac ring are pale backgrounds. A colour that is already
 * dark is returned unchanged.
 */
export function readableInk(color: string): string {
  const [r, g, b] = [1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  if (!(lightness > MAX_LIGHTNESS)) return color;
  const chroma = max - min;
  const saturation = chroma === 0 ? 0 : chroma / (1 - Math.abs(2 * lightness - 1));
  // The same hue and saturation at the lower lightness.
  const newChroma = (1 - Math.abs(2 * MAX_LIGHTNESS - 1)) * Math.min(saturation, 0.8);
  const channel = (value: number) => {
    const share = chroma === 0 ? 0 : (value - min) / chroma;
    const result = MAX_LIGHTNESS - newChroma / 2 + share * newChroma;
    return Math.round(result * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(r)}${channel(g)}${channel(b)}`;
}

export function wheelBodyColor(
  settings: Pick<Settings, "colors" | "wheel">,
  body: Body,
  longitude: number,
): string {
  if (settings.wheel.planetColors !== "sign") return settings.colors.bodies[body];
  const sign = SIGNS[Math.floor(longitude / 30) % 12];
  return readableInk(settings.colors.elements[elementOf(sign)]);
}
