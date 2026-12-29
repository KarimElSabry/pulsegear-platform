# The Instagram agent (inside the website)

## Install or update
1. Copy the files of this step over your project (same paths).
2. First time only: Supabase > SQL Editor > run `supabase/migrations/20261228_01_instagram_agent.sql`.
3. Vercel > Settings > Environment Variables: `ANTHROPIC_API_KEY`, `AGENT_KEY` (first time only). Optional: `AGENT_MODEL` (any Claude model; default claude-haiku-5-5), `AGENT_DAILY_LIMIT` (default 400).
4. Push. ManyChat stays as it is: External Request to `/api/instagram-agent`, condition `handover is 1` → Add Tag `human`.

## Handover: the `human` tag is the only switch
- The agent hands over ONCE: one reply to the customer, one Telegram message to you. ManyChat adds the tag `human`.
- While the tag is on the contact, the agent is silent. Nothing else to do.
- To give the chat back to the agent: remove the tag `human` in ManyChat. That is all (no Supabase step any more).
- Wait about 5 minutes after a handover before removing the tag. A message that arrives sooner is treated as "ManyChat did not add the tag": the customer gets one "the team will reply" line and you get a Telegram warning to check the flow.

## Changing how it talks
Edit `agent/system-prompt.md` or `agent/knowledge-ar.md`, run `node scripts/build-agent-prompt.mjs` inside your project, commit, push.

## Where to look
- Every message and reply: Supabase table `agent_leads`. Memory per customer: `agent_memory`. Your approved answers: `agent_answers`.
- A Telegram "Agent could not answer" means the model was too slow or returned a bad answer once. The customer was asked to send the message again; nothing is tagged.
