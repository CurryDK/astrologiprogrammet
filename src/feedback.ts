// "Send feedback": what a message to the developer holds, and the picture
// of the screen that goes with it. The backend stores and delivers it.

import type { ChartRecord } from "./astro";

export type FeedbackKind = "bug" | "wish";

/** One message, as the backend and the relay receive it. */
export type Feedback = {
  /** A UUID; names the screenshot file at the relay. */
  id: string;
  kind: FeedbackKind;
  message: string;
  /** Facts about the program at that moment. */
  context: Record<string, string>;
  /** The settings as JSON text. */
  settings: string | null;
  /** The open chart as JSON text, when attached. */
  chart: string | null;
  /** A PNG of the screen as base64, when attached. */
  screenshot: string | null;
};

/** Why a message stayed in the program: no connection, or the receiver's refusal (its status code). */
export type FeedbackProblem =
  | { kind: "unreachable"; detail: string }
  | { kind: "refused"; detail: number };

/** `sent` is false when the message is kept to be sent at the next start. */
export type FeedbackOutcome = { sent: boolean; problem: FeedbackProblem | null };

/** What the user is told when a message was kept, and the detail the developer needs. */
export function keptText(problem: FeedbackProblem | null): { message: string; detail: string | null } {
  const kept = "Din besked er gemt og bliver sendt automatisk, næste gang programmet starter.";
  if (problem?.kind === "refused") {
    return {
      message: `Beskeden kunne ikke afleveres lige nu – fejlen ligger ikke hos dig. ${kept}`,
      detail: `Modtageren svarede ${problem.detail}`,
    };
  }
  return {
    message: `Der kunne ikke oprettes forbindelse lige nu. ${kept}`,
    detail: problem?.detail ?? null,
  };
}

const VIEW_LABELS: Record<string, string> = {
  start: "Start",
  archive: "Arkiv",
  transit: "Transitter",
  synodic: "Planetcyklusser",
  settings: "Indstillinger",
  changelog: "Ændringslog",
  chart: "Horoskop",
  live: "Live Chart",
  solarReturn: "Solar Return",
  form: "Horoskopformular",
  "report:yearLord": "Årshersker",
  "report:timing": "Aspekttid",
  "report:search": "Søgning",
  "report:synodic": "Planetcyklusser (ved et horoskop)",
};

/** The screen the user was on, in the words of the menus. */
export function viewLabel(view: { name: string; kind?: string }): string {
  const key = view.kind ? `${view.name}:${view.kind}` : view.name;
  return VIEW_LABELS[key] ?? key;
}

export type FeedbackDraft = {
  kind: FeedbackKind;
  message: string;
  /** The picture taken when the dialog was opened; null when left out. */
  screenshot: string | null;
  /** The open chart; null when there is none or it is left out. */
  chart: ChartRecord | null;
};

export type FeedbackSurroundings = {
  id: string;
  version: string | null;
  view: string;
  /** The settings object as it is stored. */
  settings: unknown;
  userAgent: string;
  windowSize: string;
  now: Date;
};

/** Puts what the user wrote together with what the program knows by itself. */
export function buildFeedback(draft: FeedbackDraft, around: FeedbackSurroundings): Feedback {
  return {
    id: around.id,
    kind: draft.kind,
    message: draft.message.trim(),
    context: {
      version: around.version ?? "ukendt",
      visning: around.view,
      vindue: around.windowSize,
      tidspunkt: around.now.toISOString(),
      system: around.userAgent,
    },
    settings: JSON.stringify(around.settings, null, 1),
    chart: draft.chart ? JSON.stringify(draft.chart, null, 1) : null,
    screenshot: draft.screenshot,
  };
}

/** The backend refuses a larger picture (base64 characters). */
const MAX_SCREENSHOT_CHARS = 5_500_000;
const PNG_PREFIX = "data:image/png;base64,";

/**
 * A picture of the whole page as it stands, as base64 PNG; null when it
 * cannot be made. A picture too large to send is taken again at half size.
 * Elements with the class `ignore` are left out: the feedback dialog itself,
 * which is open while the picture is made (that takes some seconds).
 */
export async function captureScreen(ignore: string): Promise<string | null> {
  try {
    const { toPng } = await import("html-to-image");
    const background = getComputedStyle(document.documentElement).backgroundColor;
    for (const pixelRatio of [1, 0.5]) {
      const url = await toPng(document.body, {
        pixelRatio,
        backgroundColor: background,
        filter: (node) => !(node instanceof Element && node.classList.contains(ignore)),
      });
      if (!url.startsWith(PNG_PREFIX)) return null;
      const picture = url.slice(PNG_PREFIX.length);
      if (picture.length <= MAX_SCREENSHOT_CHARS) return picture;
    }
    return null;
  } catch (error) {
    console.warn("Skærmbilledet kunne ikke tages:", error);
    return null;
  }
}
