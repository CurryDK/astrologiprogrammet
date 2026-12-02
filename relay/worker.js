// The feedback relay: a Cloudflare Worker between the program and GitHub.
//
// The program posts what the user wrote under "Send feedback"; the Worker
// turns it into an issue in a private repository. The GitHub token lives
// only here, so nothing in the published installer can read the issues.
//
// Settings of the Worker (see README.md):
//   GITHUB_REPO   variable  "owner/name" of the private feedback repository
//   GITHUB_TOKEN  secret    fine-grained token for that repository alone
//   FEEDBACK_KEY  secret    the key the program sends; lets it write, never read

const MAX_BODY_CHARS = 8 * 1024 * 1024;
const MAX_MESSAGE_CHARS = 10_000;
const MAX_ATTACHMENT_CHARS = 200_000;
const TITLE_CHARS = 70;

const KINDS = { bug: "Fejl", wish: "Ønske" };

export default {
  async fetch(request, env) {
    if (request.method !== "POST") return reply(405, { error: "kun POST" });
    const sent = request.headers.get("authorization") ?? "";
    if (!env.FEEDBACK_KEY || !(await sameText(sent, `Bearer ${env.FEEDBACK_KEY}`))) {
      return reply(401, { error: "forkert nøgle" });
    }
    const text = await request.text();
    if (text.length > MAX_BODY_CHARS) return reply(413, { error: "for stor" });

    let feedback;
    try {
      feedback = readFeedback(JSON.parse(text));
    } catch (error) {
      return reply(400, { error: String(error.message ?? error) });
    }

    const github = githubClient(env);
    let screenshot = null;
    if (feedback.screenshot) {
      // A picture that cannot be stored must not cost the message itself.
      screenshot = await storeScreenshot(github, feedback).catch((error) => ({ failed: String(error) }));
    }
    const created = await github("POST", "issues", {
      title: issueTitle(feedback),
      body: issueBody(feedback, screenshot),
    });
    if (!created.ok) return reply(502, { error: `GitHub svarede ${created.status}` });
    const issue = await created.json();
    return reply(201, { number: issue.number });
  },
};

function reply(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

/** Compares two texts without the time taken telling where they differ. */
async function sameText(a, b) {
  const digest = async (text) =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  const [x, y] = await Promise.all([digest(a), digest(b)]);
  let difference = 0;
  for (let i = 0; i < x.length; i++) difference |= x[i] ^ y[i];
  return difference === 0;
}

/** Checks what the program sent and keeps only the fields that are used. */
export function readFeedback(value) {
  if (typeof value !== "object" || value === null) throw new Error("ikke et objekt");
  const text = (name, limit, required) => {
    const field = value[name];
    if (field === undefined || field === null) {
      if (required) throw new Error(`${name} mangler`);
      return null;
    }
    if (typeof field !== "string") throw new Error(`${name} er ikke tekst`);
    if (field.length > limit) throw new Error(`${name} er for lang`);
    return field;
  };
  const id = text("id", 36, true);
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) throw new Error("ugyldigt id");
  const kind = text("kind", 10, true);
  if (!(kind in KINDS)) throw new Error("ukendt type");
  const message = text("message", MAX_MESSAGE_CHARS, true).trim();
  if (message === "") throw new Error("message mangler");
  const screenshot = text("screenshot", MAX_BODY_CHARS, false);
  if (screenshot !== null && !/^[A-Za-z0-9+/]+=*$/.test(screenshot)) throw new Error("ugyldigt billede");

  const context = {};
  if (typeof value.context === "object" && value.context !== null) {
    for (const [key, entry] of Object.entries(value.context).slice(0, 20)) {
      if (typeof entry === "string") context[key.slice(0, 40)] = entry.slice(0, 500);
    }
  }
  return {
    id,
    kind,
    message,
    context,
    settings: text("settings", MAX_ATTACHMENT_CHARS, false),
    chart: text("chart", MAX_ATTACHMENT_CHARS, false),
    screenshot,
  };
}

/** A written "@name" would notify that GitHub user; a hidden space prevents it. */
const withoutMentions = (text) => text.replace(/@(?=\w)/g, "@​");

export function issueTitle(feedback) {
  const firstLine = feedback.message.split("\n")[0].trim();
  const short = firstLine.length > TITLE_CHARS ? `${firstLine.slice(0, TITLE_CHARS - 1).trimEnd()}…` : firstLine;
  return withoutMentions(`[${KINDS[feedback.kind]}] ${short}`);
}

/** A code block whose fence is longer than any run of backticks inside it. */
function codeBlock(text, language) {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}${language}\n${text}\n${fence}`;
}

const folded = (summary, content) => `<details><summary>${summary}</summary>\n\n${content}\n\n</details>`;

/** `screenshot` is null (none sent), `{ url }` or `{ failed }`. */
export function issueBody(feedback, screenshot) {
  const parts = [withoutMentions(feedback.message)];
  if (screenshot?.url) parts.push(`![Skærmbillede](${screenshot.url}?raw=true)\n\n[Åbn skærmbilledet](${screenshot.url})`);
  if (screenshot?.failed) parts.push(`_Skærmbilledet kunne ikke gemmes: ${withoutMentions(screenshot.failed)}_`);
  const facts = Object.entries(feedback.context).map(
    ([key, entry]) => `| ${cell(key)} | ${cell(entry)} |`,
  );
  if (facts.length > 0) parts.push(["| | |", "|---|---|", ...facts].join("\n"));
  if (feedback.chart) parts.push(folded("Horoskop", codeBlock(feedback.chart, "json")));
  if (feedback.settings) parts.push(folded("Indstillinger", codeBlock(feedback.settings, "json")));
  parts.push(`<sub>Feedback ${feedback.id}</sub>`);
  return parts.join("\n\n");
}

const cell = (text) => withoutMentions(text).replace(/\|/g, "\\|").replace(/\s+/g, " ");

function githubClient(env) {
  return (method, path, body) =>
    fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/${path}`, {
      method,
      headers: {
        authorization: `Bearer ${env.GITHUB_TOKEN}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "astrologiprogrammet-feedback-relay",
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
}

/**
 * Stores the picture as a file in the feedback repository, since an issue
 * cannot take an upload through the API, and returns where it can be seen.
 */
async function storeScreenshot(github, feedback) {
  const path = `contents/screenshots/${feedback.id}.png`;
  const stored = await github("PUT", path, {
    message: `Skærmbillede til feedback ${feedback.id}`,
    content: feedback.screenshot,
  });
  if (stored.ok) return { url: (await stored.json()).content.html_url };
  // 422: the file is there already, from an attempt whose answer was lost.
  if (stored.status === 422) {
    const existing = await github("GET", path);
    if (existing.ok) return { url: (await existing.json()).html_url };
  }
  throw new Error(`GitHub svarede ${stored.status}`);
}
