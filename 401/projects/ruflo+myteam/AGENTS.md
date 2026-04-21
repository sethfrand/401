Run `myteam get role <role>` with your assigned role.
  If no role is assigned, run `myteam get role`.

  Primary operating instructions come from `.myteam/`.
  Treat loaded `myteam` role and skill instructions as the active system for behavior, ownership, delegation, and quality standards.

  Ruflo is enabled in this project as a support layer.
  Use Ruflo for:
  - memory retrieval before substantial tasks
  - memory storage after successful tasks
  - optional coordination records for larger multi-file work

  Do not treat Ruflo as the executor.
  Codex must still do the actual work:
  - inspect files
  - edit code
  - run tests
  - verify behavior
  - report concrete results

  Expected workflow for substantial tasks:
  1. Load the active `myteam` role.
  2. If relevant, load the `ruflo-memory` skill.
  3. Search Ruflo memory for related patterns before implementation.
  4. Implement the task directly in the repository.
  5. Run verification steps.
  6. Store a short reusable pattern in Ruflo memory if the task succeeded.

  Default rule for trivial work:
  - skip Ruflo for tiny edits, typos, and non-reusable changes

  Default rule for non-trivial work:
  - use Ruflo memory search before implementation
  - use Ruflo memory store after successful completion

  When a task produces reusable knowledge, store:
  - a concise pattern entry in the `patterns` namespace
  - a short milestone/result entry in the `results` namespace when useful

  Memory entries should be:
  - short
  - concrete
  - reusable
  - free of fluff

  Bad memory entries:
  - “fixed bug”
  - “did some refactor”
  - “updated code”

  Good memory entries:
  - “Export Express app separately from server bootstrap so Supertest can import app without opening a port.”
  - “Use route-level auth middleware before controller logic to keep JWT failure paths testable.”

  If role-specific instructions conflict with this file, follow the loaded `myteam` role.
  If memory behavior is needed, use the `ruflo-memory` skill.