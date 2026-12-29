STEP 68: the agent "small hiccup" replies

WHAT CHANGED
- The request to Claude now switches long "thinking" off (Haiku) or to the lightest level (Sonnet), and allows a longer answer.
- The Telegram warning now ends with "Why: ..." (the real error).
- Two failures in a row for one customer = handover: ManyChat adds the "human" tag and the agent stops.
- Knows the new cancellation rule (shipping costs after sourcing).

IF IT STILL FAILS, read the "Why" line:
- "credit balance is too low" -> add credit at console.anthropic.com (Plans & Billing)
- "401" -> ANTHROPIC_API_KEY in Vercel is wrong
- "404" or "model" -> AGENT_MODEL in Vercel is misspelled: delete it, or use claude-haiku-5-5 / claude-sonnet-5-6
- "did not answer within" -> send me the message
