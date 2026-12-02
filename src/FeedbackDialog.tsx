import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "./api";
import type { ChartRecord } from "./astro";
import { buildFeedback, captureScreen, keptText, type FeedbackKind, type FeedbackProblem } from "./feedback";
import { useSettings } from "./settings";

type Props = {
  /** The program's version; null until it is known. */
  version: string | null;
  /** The screen the user is on, in the words of the menus. */
  view: string;
  /** The chart that is open, if any. */
  chart: ChartRecord | null;
};

type State =
  | { step: "closed" }
  /** `screenshot` is undefined while the picture is being made, null when there is none. */
  | { step: "writing"; screenshot: string | null | undefined; sending: boolean; error: string | null }
  | { step: "done"; sent: boolean; problem: FeedbackProblem | null };

/**
 * The "Send feedback" button of the top bar and its dialog: the user writes
 * a message, and it reaches the developer with a picture of the screen and
 * what the program knows about itself.
 */
export function FeedbackButton({ version, view, chart }: Props) {
  const { settings } = useSettings();
  const [state, setState] = useState<State>({ step: "closed" });
  const [kind, setKind] = useState<FeedbackKind>("bug");
  const [message, setMessage] = useState("");
  const [withScreenshot, setWithScreenshot] = useState(true);
  const [withChart, setWithChart] = useState(true);
  const textarea = useRef<HTMLTextAreaElement>(null);
  /** The picture being made for the dialog that is open. */
  const capture = useRef<Promise<string | null>>(Promise.resolve(null));

  const writing = state.step === "writing";
  useEffect(() => {
    if (writing) textarea.current?.focus();
  }, [writing]);

  const open = state.step === "writing" || state.step === "done";
  const busy = state.step === "writing" && state.sending;
  useEffect(() => {
    if (!open || busy) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setState({ step: "closed" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy]);

  function start() {
    // The dialog opens at once; the picture, which leaves the dialog out,
    // takes some seconds and appears when it is ready.
    const taking = captureScreen("feedback-backdrop");
    capture.current = taking;
    setState({ step: "writing", screenshot: undefined, sending: false, error: null });
    taking.then((screenshot) => {
      if (capture.current !== taking) return;
      setState((now) => (now.step === "writing" ? { ...now, screenshot } : now));
    });
  }

  async function send() {
    setState((now) => (now.step === "writing" ? { ...now, sending: true, error: null } : now));
    try {
      const feedback = buildFeedback(
        {
          kind,
          message,
          screenshot: withScreenshot ? await capture.current : null,
          chart: withChart ? chart : null,
        },
        {
          id: crypto.randomUUID(),
          version,
          view,
          settings,
          userAgent: navigator.userAgent,
          windowSize: `${window.innerWidth} × ${window.innerHeight}`,
          now: new Date(),
        },
      );
      const outcome = await api.feedbackSend(feedback);
      setMessage("");
      setState({ step: "done", sent: outcome.sent, problem: outcome.problem });
    } catch (reason) {
      setState((now) => (now.step === "writing" ? { ...now, sending: false, error: String(reason) } : now));
    }
  }

  return (
    <>
      <button
        className="feedback-open"
        title="Skriv til udvikleren om en fejl eller et ønske"
        onClick={start}
      >
        Send feedback
      </button>

      {/* Outside the top bar, whose button style it must not inherit. */}
      {open && createPortal(
        <div className="feedback-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !busy) setState({ step: "closed" });
        }}>
          <div className="feedback-dialog" role="dialog" aria-modal="true" aria-labelledby="feedback-title">
            <h2 id="feedback-title">Send feedback</h2>

            {state.step === "done" && (
              <>
                <p role="status">
                  {state.sent ? "Tak – din besked er sendt." : keptText(state.problem).message}
                </p>
                {!state.sent && keptText(state.problem).detail && (
                  <p className="feedback-note">Teknisk: {keptText(state.problem).detail}</p>
                )}
                <div className="feedback-actions">
                  <button className="primary" autoFocus onClick={() => setState({ step: "closed" })}>
                    Luk
                  </button>
                </div>
              </>
            )}

            {state.step === "writing" && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  send();
                }}
              >
                <div className="feedback-kind" role="radiogroup" aria-label="Hvad drejer det sig om?">
                  <label>
                    <input type="radio" name="feedback-kind" checked={kind === "bug"} onChange={() => setKind("bug")} />
                    Noget virker ikke
                  </label>
                  <label>
                    <input type="radio" name="feedback-kind" checked={kind === "wish"} onChange={() => setKind("wish")} />
                    Ønske eller forslag
                  </label>
                </div>

                <label className="feedback-message">
                  Beskriv det med dine egne ord
                  <textarea
                    ref={textarea}
                    rows={7}
                    maxLength={10000}
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                  />
                </label>

                {state.screenshot !== null && (
                  <label className="feedback-check">
                    <input
                      type="checkbox"
                      checked={withScreenshot}
                      onChange={(event) => setWithScreenshot(event.target.checked)}
                    />
                    Vedhæft et billede af skærmen, som den så ud lige før
                    {withScreenshot && state.screenshot && (
                      <img src={`data:image/png;base64,${state.screenshot}`} alt="Billede af skærmen" />
                    )}
                  </label>
                )}

                {chart && (
                  <label className="feedback-check">
                    <input
                      type="checkbox"
                      checked={withChart}
                      onChange={(event) => setWithChart(event.target.checked)}
                    />
                    Vedhæft det åbne horoskop ({chart.name}) med fødselsdata, så beregningen kan efterprøves
                  </label>
                )}

                <p className="feedback-note">
                  Beskeden går direkte til udvikleren sammen med programmets version og dine indstillinger.
                </p>

                {state.error && <p className="error">Beskeden kunne ikke sendes: {state.error}</p>}

                <div className="feedback-actions">
                  <button type="button" disabled={state.sending} onClick={() => setState({ step: "closed" })}>
                    Annuller
                  </button>
                  <button type="submit" className="primary" disabled={state.sending || message.trim() === ""}>
                    {state.sending ? "Sender …" : "Send"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
