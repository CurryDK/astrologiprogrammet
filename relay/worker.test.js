import { afterEach, describe, expect, it, vi } from "vitest";
import worker, { issueBody, issueTitle, readFeedback } from "./worker.js";

const env = { GITHUB_REPO: "owner/feedback", GITHUB_TOKEN: "token", FEEDBACK_KEY: "key" };
const id = "3f2b8c1e-0a4d-4e6f-9b7a-1c2d3e4f5a6b";
const feedback = (extra = {}) => ({
  id,
  kind: "bug",
  message: "Månen står forkert\nSe billedet",
  context: { version: "0.12.0", view: "Live Chart" },
  ...extra,
});

const post = (body, key = "key") =>
  worker.fetch(
    new Request("https://relay.example", {
      method: "POST",
      headers: { authorization: `Bearer ${key}` },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    env,
  );

/** Stands in for GitHub; records the calls and answers from `answers` in turn. */
function github(...answers) {
  const calls = [];
  vi.stubGlobal("fetch", async (url, init) => {
    calls.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : null, headers: init.headers });
    const [status, body] = answers.shift() ?? [500, {}];
    return new Response(JSON.stringify(body), { status });
  });
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("the feedback relay", () => {
  it("refuses a request without the right key before reading it", async () => {
    const calls = github();
    expect((await post(feedback(), "wrong")).status).toBe(401);
    expect((await worker.fetch(new Request("https://relay.example"), env)).status).toBe(405);
    expect(calls).toHaveLength(0);
  });

  it("refuses what is not feedback", async () => {
    github();
    expect((await post("not json")).status).toBe(400);
    expect((await post(feedback({ message: "   " }))).status).toBe(400);
    expect((await post(feedback({ kind: "other" }))).status).toBe(400);
    expect((await post(feedback({ id: "../../x" }))).status).toBe(400);
    expect((await post(feedback({ screenshot: "<svg>" }))).status).toBe(400);
  });

  it("creates an issue from the message", async () => {
    const calls = github([201, { number: 7 }]);
    const response = await post(feedback());
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ number: 7 });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://api.github.com/repos/owner/feedback/issues");
    expect(calls[0].headers.authorization).toBe("Bearer token");
    expect(calls[0].body.title).toBe("[Fejl] Månen står forkert");
    expect(calls[0].body.body).toContain("| version | 0.12.0 |");
  });

  it("stores the screenshot as a file and shows it in the issue", async () => {
    const url = `https://github.com/owner/feedback/blob/main/screenshots/${id}.png`;
    const calls = github([201, { content: { html_url: url } }], [201, { number: 8 }]);
    expect((await post(feedback({ screenshot: "aGVq" }))).status).toBe(201);
    expect(calls[0].method).toBe("PUT");
    expect(calls[0].url).toContain(`/contents/screenshots/${id}.png`);
    expect(calls[0].body.content).toBe("aGVq");
    expect(calls[1].body.body).toContain(`![Skærmbillede](${url}?raw=true)`);
  });

  it("finds the screenshot of an earlier attempt instead of failing", async () => {
    const url = `https://github.com/owner/feedback/blob/main/screenshots/${id}.png`;
    const calls = github([422, {}], [200, { html_url: url }], [201, { number: 9 }]);
    expect((await post(feedback({ screenshot: "aGVq" }))).status).toBe(201);
    expect(calls[2].body.body).toContain(url);
  });

  it("still creates the issue when the screenshot cannot be stored", async () => {
    const calls = github([500, {}], [201, { number: 10 }]);
    expect((await post(feedback({ screenshot: "aGVq" }))).status).toBe(201);
    expect(calls[1].body.body).toContain("Skærmbilledet kunne ikke gemmes");
  });

  it("reports a failure at GitHub so the program keeps the message", async () => {
    github([403, {}]);
    expect((await post(feedback())).status).toBe(502);
  });
});

describe("the issue text", () => {
  it("shortens a long first line in the title", () => {
    const title = issueTitle(readFeedback(feedback({ kind: "wish", message: "a".repeat(200) })));
    expect(title.startsWith("[Ønske] aaa")).toBe(true);
    expect(title.length).toBeLessThanOrEqual("[Ønske] ".length + 70);
  });

  it("never notifies a GitHub user that the message happens to name", () => {
    const read = readFeedback(feedback({ message: "spørg @someone" }));
    expect(issueTitle(read)).not.toContain("@someone");
    expect(issueBody(read, null)).not.toContain("@someone");
  });

  it("keeps a chart with backticks in its name inside its code block", () => {
    const chart = JSON.stringify({ name: "``` @x" });
    const body = issueBody(readFeedback(feedback({ chart })), null);
    expect(body).toContain("````json\n" + chart + "\n````");
  });
});
