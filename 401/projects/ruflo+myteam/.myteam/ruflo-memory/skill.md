 ---
  name: ruflo-memory
  description: Use Ruflo to retrieve relevant prior patterns before substantial work and store concise reusable patterns after successful completion.
  ---

  # Quick Workflow

  Use this skill for:
  - multi-file implementation
  - bug fixes with reusable lessons
  - new feature work
  - test strategy that may apply again
  - architecture or project-structure decisions

  Do not use this skill for:
  - trivial copy edits
  - one-line typo fixes
  - throwaway experiments
  - changes with no reusable value

  Before implementation:
  1. Identify 3 to 8 task keywords that describe the actual work.
  2. Run a Ruflo memory search using those keywords.
  3. Review the results briefly.
  4. Reuse only patterns that are clearly relevant.

  Suggested command:

  ```bash
  npx -y ruflo@latest memory search --query "task keywords" --namespace patterns
```
  During implementation:

  1. Let Codex do the real work.
  2. Do not stop after any Ruflo command.
  3. Do not wait for Ruflo to execute the task.
  4. Inspect files, make edits, run tests, and verify results directly.

  After successful completion:

  1. Decide whether the result is worth remembering.
  2. Store only high-signal reusable knowledge.
  3. Prefer one short pattern entry over many noisy entries.

  Suggested pattern command:

  npx -y ruflo@latest memory store \
    --key "pattern-short-stable-name" \
    --value "Short reusable summary of what worked and why." \
    --namespace patterns

  Suggested result command:

  npx -y ruflo@latest memory store \
    --key "result-short-milestone-name" \
    --value "Short summary of the completed milestone." \
    --namespace results

  Storage rules:

  - Store patterns, not raw transcripts.
  - Store outcomes that would help with a future similar task.
  - Avoid duplicate entries.
  - Avoid vague summaries.
  - Avoid storing failed experiments unless they are important constraints.

  Preferred memory value format:

  - problem
  - solution
  - key implementation constraint

  Example good entry:

  - Express API tests should import the app object from app.js while server.js owns listen() so tests do not bind a network port.

  Example bad entry:

  - Fixed API tests.

  # Handoff

  Use this skill when a role needs memory support but still owns implementation.

  If handing off to another role, give:

  - the task objective
  - the key search terms already used
  - any relevant Ruflo results
  - the specific pattern that should be stored after success

  This skill does not own code execution.
  This skill supports retrieval and memory capture only.