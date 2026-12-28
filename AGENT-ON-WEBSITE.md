# Instagram agent on the website (no Make)

## 1. Copy files
Copy the whole `UPDATE-bot-context` folder over your project (same paths), plus `step50` (numeric product links).
New: `agent/`, `scripts/build-agent-prompt.mjs`, `src/lib/agent.ts`, `src/lib/agent-prompt.generated.ts`, `src/app/api/instagram-agent/route.ts`, `supabase/migrations/20261228_01_instagram_agent.sql`.

## 2. Supabase
SQL Editor > paste `20261228_01_instagram_agent.sql` > Run. (Safe to run twice.)

## 3. Vercel > Settings > Environment Variables (then Redeploy)
- `ANTHROPIC_API_KEY` = your Claude key
- `AGENT_KEY` = a NEW long random password (not BOT_FEED_KEY). Keep it for step 4.
- Voice notes: `OPENAI_API_KEY` + `TRANSCRIBE_MODEL=gpt-4o-transcribe` + `TRANSCRIBE_LANGUAGE=ar` (already set from before is fine)
- Optional: `AGENT_MODEL` (default claude-haiku-5-5), `AGENT_DAILY_LIMIT` (default 400 messages a day)

## 4. ManyChat: change the existing External Request
- URL: `https://YOUR-SITE/api/instagram-agent` (when the .com arrives, change only this URL)
- Method POST. Headers: `Content-Type: application/json` and `Authorization: Bearer <AGENT_KEY>` (remove x-make-apikey)
- Body: same as now (`id`, `first_name`, `ig_username`, `text`)
- Response mapping: same (`$.reply` -> ai_reply, `$.handover` -> handover)
- Condition after it: field `handover`, **is equal to**, value `1` (ManyChat stores true as 1).

## 5. Test
Send a message to your Instagram. Then Supabase > Table Editor > `agent_leads`: a new row with the reply. A handover also sends Telegram "Human needed".

## Daily use
- Customers/leads: table `agent_leads`. Memory: `agent_memory`. Approved answers: add rows to `agent_answers` (question, answer, active=true).
- Release a customer from "with the team" (so the AI answers again): `agent_memory` > clear `handed_over_until`.
- Changed the prompt? Edit `agent/system-prompt.md` or `agent/knowledge-ar.md`, run `node scripts/build-agent-prompt.mjs`, commit, deploy.
