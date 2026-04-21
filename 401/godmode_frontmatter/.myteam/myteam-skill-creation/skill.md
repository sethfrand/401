---
name: "myteam-skill-creation"
description: "Scaffolds a new .myteam skill via CLI interview, draft, and verification."
tags: ["myteam", "scaffolding"]
use_when: ["a role needs a reusable procedure added as a standalone skill"]
do_not_use_when: ["the capability is role-specific and belongs in that role's workflow steps, not a separate skill"]
---

# MyTeam Skill Creation

## Hard Limits
- Never write files manually — run `myteam new skill <path>` first, always
- Never proceed past a CLI error — stop and report it
- Never report completion until all verification checks pass
- Workflow steps must be concrete imperative commands — no prose descriptions
- Share draft file paths only — never paste file content into the conversation

## Resources
- CLI scaffold command: `myteam new skill <skill_path>`
- CLI verification command: `myteam get skill <skill_path>`
- Draft output directory: `/tmp/`

## Steps

### 1 — Interview

Ask one group at a time. Wait for answers before showing the next group.

**Group 1 — Identity**
- Skill name (kebab-case, e.g. `run-migrations`)
- Which role will use this skill?
- One-sentence description of the capability or procedure it adds

**Group 2 — Trigger and Scope**
- When should an agent adopt this skill? Give specific conditions, not categories
- When should it not be used, even if it seems relevant?

**Group 3 — Workflow and Handoff**
- Ordered steps the agent takes — specific enough that no interpretation is needed
- Any scripts, tools, config files, or external resources needed; where they live; how to invoke them
- What to report when complete; what to report if blocked

If any answer is vague (e.g. "just do the normal steps"), ask one concrete follow-up only.
Do not ask follow-ups on answers that are already specific.

### 2 — Draft

Using interview answers, write both files:
- `/tmp/draft-skill-<skill-name>.md`
- `/tmp/draft-info-<skill-name>.md`

Share the file paths. Do not paste content into the conversation.
Say: *"Review the drafts at the paths above. Approve or request changes before I scaffold."*
Wait for explicit approval. Apply revision requests by editing draft files in place and sharing paths again.
Max 3 revision rounds. If unresolved after 3, stop and report what is blocking agreement.

### 3 — Scaffold

Execute in strict order. Do not skip or reorder steps.

1. Run `myteam new skill <skill_path>`
   - If it errors: stop immediately, report the full CLI output, wait for instruction
   - If it succeeds: continue
2. Write approved content to `.myteam/<role>/<skill>/skill.md`
3. Write approved content to `.myteam/<role>/<skill>/info.md`

### 4 — Verify

Run `myteam get skill <skill_path>` and check every item:

- [ ] Command exits without error
- [ ] `## Steps` section present with numbered items
- [ ] `## Handoff` section present with both `Complete` and `Blocked` cases
- [ ] `## Resources` present if external tools were listed in the interview; omitted entirely if none
- [ ] No placeholder text anywhere (no `<fill in>`, no angle-bracket tokens)
- [ ] `info.md` is 2–3 sentences with an explicit trigger condition stated

If any item fails: fix the specific file, re-run `myteam get skill <skill_path>`.
Max 2 fix attempts. If still failing after 2: stop, report exactly which check failed and why, wait for instruction.

## Handoff
- Complete: report skill path, parent role, `myteam get skill` ✓, one-line capability summary. Return to caller.
- Blocked: report exact CLI error or failed check, which file is involved, what input is needed to unblock.

---

## File Formats

### skill.md

```markdown
---
name: "<kebab-case>"
description: "<one sentence>"
tags: ["<tag>"]
use_when: ["<specific trigger condition>"]
do_not_use_when: ["<specific exclusion>"]
---

# <Skill Name>

## Resources
(Omit this section entirely if no external tools, scripts, or files are needed.)
- <resource name>: <location> — <how to invoke>

## Steps
1. <Concrete imperative action — no interpretation needed>
2. <Next action>
3. (continue for all steps)

## Handoff
- Complete: <exact output or artifact to return, and to whom>
- Blocked: <what information to include, what to try next>
```

### info.md

2–3 sentences answering:
1. What capability does this skill add?
2. When should an agent reach for it?
3. One exclusion — what it should not be used for.

```markdown
`<skill-name>` enables <capability or outcome>. Use this skill when <specific trigger condition>.
Do not use it for <common misuse or exclusion>.
```