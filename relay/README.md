# Feedback relay

"Send feedback" in the program posts the user's message here; this Cloudflare
Worker turns it into an issue in a private GitHub repository. The GitHub token
lives only in the Worker. The program carries a key that lets it hand in
messages and nothing else, so the published installer gives no way to read
the issues.

```
program ──POST message + key──▶ Worker ──GitHub token──▶ issue in the private repository
```

A message written without a connection is kept by the program and sent at its
next start.

## One-time setup

1. **Repository.** Create a private repository for the issues, with a README so
   it has a first commit. Its `owner/name` goes in `wrangler.toml` (`GITHUB_REPO`).

2. **GitHub token.** Under *Settings → Developer settings → Fine-grained tokens*
   create a token with access to that repository only, and the permissions
   **Issues: read and write** and **Contents: read and write** (contents are
   for the screenshots, stored as files under `screenshots/`). Note its expiry
   date: when it runs out, feedback queues up in the program until step 4 is
   repeated with a new token.

3. **Key.** Make a long random key for the program:

   ```
   node -e "console.log(crypto.randomUUID() + crypto.randomUUID())"
   ```

4. **Worker.** With a (free) Cloudflare account, in this folder:

   ```
   npx wrangler login
   npx wrangler deploy
   npx wrangler secret put GITHUB_TOKEN
   npx wrangler secret put FEEDBACK_KEY
   ```

   `deploy` prints the Worker's address (`https://astrologiprogrammet-feedback.<account>.workers.dev`).

5. **Program.** Give the release build the address and the key as secrets of
   the program's repository (Bash, so no byte-order mark is added):

   ```
   printf %s "https://…workers.dev/" | gh secret set FEEDBACK_RELAY_URL
   printf %s "<the key>" | gh secret set FEEDBACK_RELAY_KEY
   ```

   They are built into the next release. A build made without them answers
   "denne udgave af programmet kan ikke sende feedback".

## Checking it

```
curl -i -X POST "https://…workers.dev/" -H "authorization: Bearer <the key>" \
  -d '{"id":"00000000-0000-4000-8000-000000000000","kind":"wish","message":"Prøve","context":{}}'
```

answers `201` with the issue number. `npx wrangler tail` shows the Worker's log.

To try the program against it locally, set `FEEDBACK_RELAY_URL` and
`FEEDBACK_RELAY_KEY` in the shell before `pnpm tauri dev`.

## Changing the key or the token

Replace the secret in the Worker (`wrangler secret put …`). A new token needs
nothing else. A new key must also be set as `FEEDBACK_RELAY_KEY` and takes
effect in the program with the next release; copies not yet updated keep their
messages queued until they are.

The tests of the Worker run with the program's own (`pnpm test`).
