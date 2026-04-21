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
If `.myteam` is present, full-project delegation to one agent is forbidden.
if the only role in `.myteam` is 'creator', delegate to that role to create additional roles for the project.
the creator will propose roles and scopes, you will need to have the user approve them before proceeding. 

Compliance gate before final response:
- Confirm at least 2 role handoffs occurred.
- Confirm no single delegated prompt requested "build end-to-end".
- Confirm checkpoints exist for each stage.
- If this protocol was not followed, the response is invalid and must be retried with staged delegation.
