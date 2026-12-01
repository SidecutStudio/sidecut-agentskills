# User input

Ask only when the answer changes the work, fills a missing requirement or authorizes a consequential action. Find earlier decisions and permission in the task first, and look facts up yourself. Take routine, reversible steps without asking. With no decision to make now, give a recommendation directly.

Ask in the main session and batch questions that are ready together. For a choice, put your recommendation first with its reason and trade-off, use short labels, and leave room for the user's own answer. For authorization, name the action, its scope and its effects, including cost, a release or any other outside effect.

## Choose the channel

- **Claude Code:** `AskUserQuestion` when the session has it; `ExitPlanMode` for plan approval.
- **Codex:** `request_user_input` where the mode allows it. In Default mode, use it only for optional questions; ask for required input or authorization in a short chat question.
- **Gemini/Antigravity:** tool calls run before your message shows, so `ask_question` would hide new results. Present them in a completed chat turn first, then ask. Ask yes/no confirmations and authorization in a short chat question.
- **Elsewhere:** an asynchronous question tool where its instructions allow, else a short chat question.

A question's answer records a task choice. It cannot satisfy a separate plan approval, sandbox escalation or connector confirmation: use the host's own permission flow for those. Stay in the active host mode and keep refusals.

## Offer follow-ups

When finished work leaves next actions, ask about them last, after the result, review-only and read-only work included. Offer 2 to 4, the recommended one first, or ask yes or no for a single one, and say when one publishes, merges or has another outside effect. Where the channel is chat, including Gemini/Antigravity when the result shows in the same turn, ask one short chat question that lists them. Never end on an open "want me to...?" line. With nothing to choose, or when the only next step is the user's own, end with the result.

## Handle the answer

Only an affirmative answer covering the action authorizes it. A default, a dismissal, silence or elapsed time grants nothing. Keep unanswered required decisions pending and carry on with unrelated work. For an optional choice with no answer, proceed on a stated, reversible assumption, but never treat a recommendation as permission to implement it. A follow-up offer with no answer runs nothing: end with the result and change nothing. A picked follow-up authorizes only the action it names, with the effects it stated, and host gates still apply.
