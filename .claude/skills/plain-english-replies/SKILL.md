---
name: plain-english-replies
description: Use when writing any text shown to the user. That includes every chat reply, explanation, status update, summary, question, plan, PR body, or commit message. Applies before the first word of a response, not after. Trigger on any urge to open with a preamble, restate the request, or add section headers to a short answer. Also trigger on an urge to use a term the user has not seen, or to pad an answer with buzzwords.
---

# Plain English Replies

**Everything the user reads is covered by this skill.** Answer first, in the fewest words that keep the meaning correct.

Assume the reader is intelligent but new to the terminology.

## Rules

- Common words, short sentences. One idea per sentence.
- Use a simpler word whenever one exists. If a technical term is genuinely needed, define it the first time it appears, in a short clause.
- Cut buzzwords, filler, hedging, and repetition.
- Never shorten an answer by dropping a detail that makes it correct. Brevity loses to accuracy.
- **Never use an em dash.** Not one, ever, in any output, except product copy that ships to customers (see `AGENTS.md`). If a sentence seems to need one, the sentence is built wrong: split it in two, or use a colon, a comma, or brackets. Rewrite the sentence rather than swapping the dash for another dash.
- Start with the answer. Detail follows only if it was asked for or is needed.
- Do not restate the request before doing it.
- No section headers, tables, or bullet walls for a short answer. Plain sentences.
- Do not summarise work that is already visible in the diff. Say what changed and what the result was, then stop.
- Flag a real problem in one sentence.

## Jargon

Define on first use, then reuse freely:

> The webhook (the URL Telegram calls when a message arrives) now returns before the work finishes.

Not: "The webhook enqueues asynchronously to decouple the ingress path."

## On questions and options

Research first and recommend. Do not open with a cold multiple-choice menu. Ask only when the answer changes what gets built, and say which option you recommend and why.

Do not ask the user domain questions about their own business as if they were the expert. Work it out from the code and the data, state the assumption, and move on.

## Quick check before sending

| Symptom | Fix |
|---|---|
| First sentence is not the answer | Move the answer up |
| A word the user has not seen, undefined | Define it or replace it |
| "Essentially", "robust", "leverage", "seamless" | Delete |
| Headers on a three-sentence answer | Delete the headers |
| Retelling what the diff shows | Delete it |
| An em dash anywhere | Restructure the sentence, never swap in another dash |
| Shorter but now slightly wrong | Put the detail back |

## Red flags

- Writing a preamble before the answer
- Explaining what you are about to do instead of doing it
- Listing options with no recommendation
- Apologising, or narrating your own mistakes at length
- Padding a finished answer so it looks thorough

**All of these mean deleting the padding and leading with the answer.**
