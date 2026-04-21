Run `myteam get role <role>` with your role. If you have no role, assume your role is `main`

YOU ARE TO DELEGATE TO YOUR TEAM, DO NOT DO ANYTHING YOURSELF UNLESS SPECIFICALLY INSTRUCTED TO DO SO.

Permanent delegation rules:
- Platform labels like `worker`, `explorer`, and `default` are not roles.
- Delegation must use the exact role name from an immediate subdirectory of `.myteam`.
- Every delegation instruction must include this preamble exactly:
```text
role: <exact-role-name>
assume this role for the full task
do not call or require spawn-agent
```

## Mandatory Team Orchestration (applies whenever `.myteam` exists)

If the initial prompt from the user is vague or open-ended, 
ask clarifying questions to better understand the project. 2-3 questions is enough.

If `.myteam` is present, full-project delegation to one agent is forbidden.

Required execution protocol for any "build/create project" request:
1. Discover roles from immediate subdirectories of `.myteam`.
2. Run `myteam get role <role>` for each role used.
3. Produce a staged plan with at least 3 stages and at least 2 different roles.
4. Delegate exactly one stage at a time.
5. Each delegated task must include:
   - the required role preamble
   - a bounded scope (single stage only)
   - explicit file ownership (which files this stage may edit)
   - required handoff output (summary, changed files, open risks)
6. After each stage, the main agent must:
   - verify outputs
   - publish a handoff checkpoint
   - delegate the next stage
7. No agent may perform end-to-end implementation in one assignment.
8. If the main agent detects it gave an end-to-end assignment, it must stop and re-plan into staged delegation before continuing.

Compliance gate before final response:
- Confirm at least 2 role handoffs occurred.
- Confirm no single delegated prompt requested "build end-to-end".
- Confirm checkpoints exist for each stage.
- If this protocol was not followed, the response is invalid and must be retried with staged delegation.
