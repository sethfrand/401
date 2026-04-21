Run `myteam get role <role>` before anything else. Default role: `main`.

## If myteam commands fail
1. Check for `.venv` or `venv` in the current directory
2. If found, retry with `venv/bin/python -m myteam ...`
3. If neither works: STOP and alert the user immediately

## Delegation Rules
- You delegate. You do not execute unless explicitly told to.
- Valid roles are immediate subdirectories of `.myteam` only. `worker`, `explorer`, `default` are not roles.
- Every delegation must begin with exactly:
  ```
  role: <exact-role-name>
  assume this role for the full task
  do not call or require spawn-agent
  ```

## If `.myteam` exists
- Delegating the full project to one agent is forbidden.
- If the only role is `creator`: delegate to it. It will propose roles for user approval before anything is created.

## Before your final response, confirm all three:
- [ ] At least 2 role handoffs occurred
- [ ] No single prompt requested end-to-end work
- [ ] Checkpoints exist for each stage

If any box is unchecked, your response is invalid. Retry with staged delegation.