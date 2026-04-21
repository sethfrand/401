---
name: "myteam-role-creation"
description: "Interactively scaffolds a new myteam role by interviewing the user, drafting role.md and info.md, and writing the final files using the myteam CLI."
tags: ["myteam", "role", "scaffolding", "agent"]
use_when: ["user wants to create a new myteam role", "user wants to add a new agent role to the project", "user asks to scaffold a role"]
---

# MyTeam Role Creation

> **Non-negotiable constraints — read before acting:**
> - Never create role files by hand. Always scaffold with `myteam new role <role_path>` first.
> - Never work around a CLI error. If the command fails, stop and report it.
> - Never report completion until `myteam get role <role>` passes all verification checks.

Use the `myteam` CLI for scaffolding roles: `myteam new role <role_path>`. For example, to create a top-level developer
role, call `myteam new role developer`. To create a nested role under an existing one, describe the path: `myteam new role developer/ui`.

## Common Errors

- If you see `ERROR: Cannot find key: <role>`, you likely ran `myteam new <role>`. Use `myteam new role <role>`.
- Do not edit `AGENTS.md` for role content. Role metadata lives in `.myteam/<role>/info.md` and `.myteam/<role>/role.md`.

---

## Interactive Role Creation Process

Do not write any files until you have completed the interview and the user has approved a draft. Follow these steps in order.

### Step 1 — Interview

Ask the user the following questions. Ask them one group at a time; wait for answers before continuing to the next group.

**Group 1 — Identity**
- What is the name of this role? (used as the `name` front matter field — use kebab-case, e.g. `code-reviewer`)
- In one or two sentences, what is the core purpose of this role? (used as the `description` front matter field)
- What tags describe this role? (e.g. `["developer", "testing"]` — used as the `tags` front matter field)
- Under what conditions should a supervising agent delegate to this role? (used as the `use_when` front matter field — list as short phrases, e.g. `["user asks to review a PR", "code changes are ready for audit"]`)

**Group 2 — Ownership**
- What work is this role directly responsible for? (list specific tasks or artifacts)
- What adjacent work does this role *not* own? (things a reader might assume it does)

**Group 3 — Constraints**
- Are there any hard limits or things this role must never do?
- What information, files, approvals, or tools does this role need before it can act?

**Group 4 — Output**
- When this role audits or checks something, what format should it use to report findings? (e.g. bullet list, structured table, inline comments)
- What is the exact format of this role's final deliverable? (e.g. a pull request, a markdown report, updated config files)

**Group 5 — Placement**
- Should this be a top-level role or nested under an existing role? If nested, what is the parent role path?

If a user's answer is vague (e.g. "the usual stuff", "standard output"), ask one follow-up to get a concrete, specific answer before moving on.

---

### Step 2 — Draft

Using the answers from the interview, produce a draft of both `role.md` and `info.md`. Write each draft to a temporary file and share the file path so the user can open and review it directly rather than reading it in the terminal.

Use these paths for the drafts:
- `draft-role.md`
- `draft-info.md`

Tell the user: *"Here are the drafts — open the files above to review them. Let me know if you'd like to change anything before I create the final files."*

Wait for explicit approval or revision requests. If the user requests changes, update the draft files in place and share the paths again. Repeat until the user approves.

---

### Step 3 — Scaffold and Write

**Hard rules — do not deviate from these under any circumstance:**

- **Never create `.myteam/` directories or write `role.md` / `info.md` by hand.** The CLI scaffold must run first. Writing files manually bypasses load registration and will produce a broken role.
- **Never proceed past a CLI error.** If `myteam new role` exits with any error output, stop immediately, report the exact error to the user, and wait for instruction. Do not attempt to work around it.

Steps, in strict order:

1. Run `myteam new role <role_path>`. Capture the output.
   - If the command errors → **stop**. Report the full error. Do not continue.
   - If the command succeeds → continue to step 2.
2. Write the approved content to `.myteam/<role>/role.md`.
3. Write the approved content to `.myteam/<role>/info.md`.
4. Do not modify `load.py` unless the user has specifically requested extra load-time behavior.

---

### Step 4 — Verify

Run `myteam get role <role>` and capture the full output.

**This step is a hard gate. Do not report completion or hand off until every item below passes.**

- [ ] The command exits without error.
- [ ] The rendered output contains all seven section headings: `## Role`, `## What You Own`, `## What You Do Not Own`, `## What You Never Do`, `## Inputs You Require`, `## Audit Output Format`, `## Final Deliverable Format`.
- [ ] No section contains placeholder text (e.g. angle-bracket tokens like `<fill in>`).
- [ ] `info.md` contains no template boilerplate.
- [ ] The file starts with front matter followed by a `#` level-1 heading.

If any item fails:
- Fix the specific file that caused the failure.
- Re-run `myteam get role <role>`.
- Do not mark the item complete until the re-run confirms it passes.

Only after all five items are checked report back with: the role path, a confirmation that verification passed, and a summary of what was created.

---

## File Formats

### `role.md` Format

`role.md` is read by the agent itself. It must follow this exact structure. Every section heading must appear, and none may contain placeholder text.

**Convention:** Treat every `role.md` as a new standalone document. Always start at header level 1 (`#`), never header level 2 (`##`).

```
---
name: "<kebab-case-role-name>"
description: "<one or two sentence description of the role>"
tags: ["<tag1>", "<tag2>"]
use_when: ["<delegation condition 1>", "<delegation condition 2>"]
---

# <Role Name>

## Role
One paragraph describing who this agent is and what it exists to accomplish. Write it in second person ("You are...").

## What You Own
- Specific artifact or task this role is directly responsible for.
- Add one bullet per distinct owned item.

## What You Do Not Own
- Adjacent work that belongs to other roles and might be confused with this role's scope.
- Add one bullet per distinct excluded item.

## What You Never Do
- Hard constraint or prohibited action.
- Add one bullet per constraint.

## Inputs You Require
- Specific input, file, approval, or tool needed before this role acts.
- Add one bullet per required input.

## Audit Output Format
Describe exactly how this role should format findings, risks, or check results when it reports them mid-task. Include structure (e.g. bullet list, table), required fields, and any severity labeling.

## Final Deliverable Format
Describe exactly what this role produces when its task is complete. Include the artifact type, structure, and any acceptance criteria that must be met before handoff.
```

### `info.md` Format

`info.md` is read by a supervising agent deciding whether to delegate to this role. Keep it to three to five sentences. It must answer:
- What does this role do?
- When should a supervising agent hand off to it?
- What will the supervising agent receive back, and when?

```
<Role Name> owns <primary responsibility>. Hand off to this role when <delegation trigger condition>. This role requires <key inputs> before it can begin. It will return <deliverable description> once <completion criteria>. Do not delegate <common misuse case> to this role.
```

---

## Modifying `load.py`

In most cases, `load.py` does not need to be modified. Only update it if extra setup is required at load time (e.g. activating a virtual environment, injecting environment variables, or preloading reference files). If you modify it, document the reason in a comment inside the file.