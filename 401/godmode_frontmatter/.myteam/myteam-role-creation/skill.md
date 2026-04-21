---
name: "myteam-role-creation"
description: "Scaffolds a new .myteam role via CLI interview, draft, and verification."
tags: ["myteam", "scaffolding"]
use_when: ["a needed role is not available in the roster repository", "user has approved creation of a new role"]
do_not_use_when: ["role exists in roster — use myteam download instead"]
---

# MyTeam Role Creation

## Hard Limits
- Never write files manually — run `myteam new role <path>` first, always
- Never proceed past a CLI error — stop and report it
- Never report completion until all verification checks pass
- Every section in role.md must be ≤5 bullets
- Share draft file paths only — never paste file content into the conversation

## Resources
- CLI scaffold command: `myteam new role <role_path>`
- CLI verification command: `myteam get role <role>`
- Draft output directory: `/tmp/`

## Steps

### 1 — Interview

Ask one group at a time. Wait for answers before showing the next group.

**Group 1 — Identity**
- Role name (kebab-case, e.g. `data-validator`)
- One-sentence purpose
- Placement: top-level or nested under which parent role?

**Group 2 — Ownership**
- What does it own? List specific artifacts or tasks, not categories
- What does it explicitly not own that someone might reasonably assume it does?

**Group 3 — Constraints and Output**
- Hard limits — things it must never do
- What inputs, files, or approvals does it need before it can act?
- Final deliverable: what artifact does it produce and what does done look like?

If any answer is vague (e.g. "the usual stuff", "standard output"), ask one concrete follow-up.
Do not ask follow-ups on answers that are already specific.

### 2 — Draft

Using interview answers, write both files:
- `/tmp/draft-role-<role-name>.md`
- `/tmp/draft-info-<role-name>.md`

Share the file paths. Do not paste content into the conversation.
Say: *"Review the drafts at the paths above. Approve or request changes before I scaffold."*
Wait for explicit approval. Apply revision requests by editing the draft files in place and sharing paths again.
Max 3 revision rounds. If unresolved after 3, stop and report what is blocking agreement.

### 3 — Scaffold

Execute in strict order. Do not skip or reorder steps.

1. Run `myteam new role <role_path>`
   - If it errors: stop immediately, report the full CLI output, wait for instruction
   - If it succeeds: continue
2. Write approved content to `.myteam/<role>/role.md`
3. Write approved content to `.myteam/<role>/info.md`

### 4 — Verify

Run `myteam get role <role>` and check every item:

- [ ] Command exits without error
- [ ] All 6 headings present: `## Role`, `## Owns`, `## Does Not Own`, `## Hard Limits`, `## Needs Before Starting`, `## Output Format`
- [ ] No placeholder text anywhere (no `<fill in>`, no angle-bracket tokens)
- [ ] No section exceeds 5 bullets
- [ ] `info.md` is 3–5 sentences with no boilerplate remaining

If any item fails: fix the specific file, re-run `myteam get role <role>`.
Max 2 fix attempts. If still failing after 2: stop, report exactly which check failed and why, wait for instruction.

## Handoff
- Complete: report role path, `myteam get role` ✓, one-line ownership summary. Return to caller.
- Blocked: report exact CLI error or failed check, which file is involved, what input is needed to unblock.

---

## File Formats

### role.md

```markdown
---
name: "<kebab-case>"
description: "<one sentence>"
tags: ["<tag>"]
use_when: ["<delegation condition>"]
---

# <Role Name>

## Role
You are... (2–3 sentences. Who you are, what you exist to produce, one key constraint.)

## Owns
- <specific artifact or task>
- <specific artifact or task>
(≤5 bullets)

## Does Not Own
- <adjacent work that belongs elsewhere>
(≤5 bullets)

## Hard Limits
- <concrete prohibited action>
(≤5 bullets)

## Needs Before Starting
- <specific file, approval, or tool required>
(≤5 bullets)

## Output Format
Describe exactly what this role returns when done: artifact type, structure, and
the acceptance criteria that must be met before handoff. (2–3 sentences max.)
```

### info.md

3–5 sentences answering:
1. What does this role produce?
2. When should a supervisor delegate to it?
3. What does it need to begin?
4. What comes back and when?
5. One common misuse to avoid.

```markdown
`<role-name>` owns <primary responsibility>. Delegate here when <specific trigger condition>.
This role requires <key inputs> before it can begin. It returns <deliverable description>
once <completion criteria>. Do not delegate <common misuse> to this role.
```