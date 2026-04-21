---
name: "myteam-skill-creation"
description: "Interactively scaffolds a new myteam skill by interviewing the user, drafting skill.md and info.md, and writing the final files using the myteam CLI."
tags: ["myteam", "skill", "scaffolding", "agent"]
use_when: ["user wants to create a new myteam skill", "user wants to add a capability to an existing role", "user asks to scaffold a skill"]
---

# MyTeam Skill Creation

> **Non-negotiable constraints — read before acting:**
> - Never create skill files by hand. Always scaffold with `myteam new skill <skill_path>` first.
> - Never work around a CLI error. If the command fails, stop and report it.
> - Never report completion until `myteam get skill <skill_path>` passes all verification checks.

Use the `myteam` CLI for scaffolding skills: `myteam new skill <skill_path>`. For example, to create an SQL skill under
a developer role, call `myteam new skill developer/sql`.

## Common Errors

- If you see `ERROR: Cannot find key: <skill>`, you likely ran `myteam new <skill>`. Use `myteam new skill <skill>`.
- Do not edit `AGENTS.md` for skill content. Skills live under `.myteam/<role>/<skill>/`.

## Directory Conventions

- Place skills under the role that uses them, e.g. `.myteam/developer/testing/`.
- Use lowercase names; prefer `-` over `_` unless the project already uses `_`.

---

## Interactive Skill Creation Process

Do not write any files until you have completed the interview and the user has approved a draft. Follow these steps in order.

### Step 1 — Interview

Ask the user the following questions. Ask them one group at a time; wait for answers before continuing to the next group.

**Group 1 — Identity**
- What is the name of this skill? (used as the `name` front matter field — use kebab-case, e.g. `run-migrations`)
- Which role will use this skill? (This determines where it is placed.)
- In one sentence, what problem does this skill solve or what capability does it add? (used as the `description` front matter field)
- What tags describe this skill? (e.g. `["database", "migrations"]` — used as the `tags` front matter field)
- Under what conditions should an agent adopt this skill? (used as the `use_when` front matter field — list as short phrases, e.g. `["user asks to run database migrations", "schema changes need to be applied"]`)

**Group 2 — Trigger**
- Under what conditions should an agent adopt this skill? (e.g. "whenever the user asks to run database migrations", "when a PR review is requested")
- Are there any conditions where this skill should *not* be used, even if it seems relevant?

**Group 3 — Workflow**
- Walk me through the steps an agent takes when performing this skill, in order.
- Are there any scripts, tools, config files, or external resources the agent needs to use? If so, where are they and how are they invoked?

**Group 4 — Handoff**
- What should the agent report when the skill completes successfully?
- What should the agent report if it gets blocked or something fails?

If a user's answer is vague (e.g. "the normal steps", "just do what makes sense"), ask one follow-up to get a concrete, specific answer before moving on.

---

### Step 2 — Draft

Using the answers from the interview, produce a draft of both `skill.md` and `info.md`. Write each draft to a temporary file and share the file path so the user can open and review it directly rather than reading it in the terminal.

Use these paths for the drafts:
- `draft-skill.md`
- `draft-info.md`

Tell the user: *"Here are the drafts — open the files above to review them. Let me know if you'd like to change anything before I create the final files."*

Wait for explicit approval or revision requests. If the user requests changes, update the draft files in place and share the paths again. Repeat until the user approves.

---

### Step 3 — Scaffold and Write

**Hard rules — do not deviate from these under any circumstance:**

- **Never create `.myteam/` directories or write `skill.md` / `info.md` by hand.** The CLI scaffold must run first. Writing files manually bypasses load registration and will produce a broken skill.
- **Never proceed past a CLI error.** If `myteam new skill` exits with any error output, stop immediately, report the exact error to the user, and wait for instruction. Do not attempt to work around it.

Steps, in strict order:

1. Run `myteam new skill <skill_path>`. Capture the output.
   - If the command errors → **stop**. Report the full error. Do not continue.
   - If the command succeeds → continue to step 2.
2. Write the approved content to `.myteam/<role>/<skill>/skill.md`.
3. Write the approved content to `.myteam/<role>/<skill>/info.md`.
4. Only modify `load.py` if the user has specified extra setup steps needed at load time.

---

### Step 4 — Verify

Run `myteam get skill <skill_path>` and capture the full output.

**This step is a hard gate. Do not report completion or hand off until every item below passes.**

- [ ] The command exits without error.
- [ ] The rendered output contains all required section headings: `## Resources` (if applicable), `## Workflow`, `## Handoff`.
- [ ] No section contains placeholder text (e.g. angle-bracket tokens like `<fill in>`).
- [ ] `info.md` contains no template boilerplate and clearly states the trigger condition.
- [ ] The file starts with front matter followed by a `#` level-1 heading.

If any item fails:
- Fix the specific file that caused the failure.
- Re-run `myteam get skill <skill_path>`.
- Do not mark the item complete until the re-run confirms it passes.

Only after all five items are checked report back with: the skill path, a confirmation that verification passed, and a summary of what was created.

---

## File Formats

### `skill.md` Format

`skill.md` is read by the agent when it adopts the skill. It must be self-contained: everything the agent needs to execute the skill must be inside this file. Follow this exact structure.

**Convention:** Treat every `skill.md` as a new standalone document. Always start at header level 1 (`#`), never header level 2 (`##`).

```
---
name: "<kebab-case-skill-name>"
description: "<one sentence description of the skill>"
tags: ["<tag1>", "<tag2>"]
use_when: ["<trigger condition 1>", "<trigger condition 2>"]
---

# <Skill Name>

Use this skill when <specific trigger condition>. Do not use this skill when <exclusion condition, if any>.

## Resources

List any scripts, tools, config files, or external references the agent needs. For each, include:
- What it is
- Where it lives
- How to invoke or use it

Omit this section if no external resources are needed.

## Workflow

1. <First concrete action. Be specific enough that no interpretation is needed.>
2. <Second action.>
3. <Continue for all steps.>

## Handoff

- If complete: report <exact output or artifact to hand back, and to whom>.
- If blocked: report <what information to include about the blocker> and suggest <next best step>.
```

### `info.md` Format

`info.md` is read by an agent deciding whether to adopt this skill. Write it as a two to three sentence pitch. It must answer:
- What does this skill enable the agent to do?
- When should the agent reach for it?

Do not describe how the skill works. That is `skill.md`'s job.

```
<Skill Name> enables <capability or outcome>. Use this skill when <trigger condition or task type>. Do not use it for <common misuse or exclusion>.
```

---

## Modifying `load.py`

`load.py` handles presenting `skill.md` to the agent. Only modify it if extra setup is required at load time — for example, activating a virtual environment, setting environment variables, or preloading reference documents. If you modify it, document the reason in a comment inside the file.