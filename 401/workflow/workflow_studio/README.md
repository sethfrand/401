# Workflow Studio

`Workflow Studio` is a native SwiftUI macOS app for building `myteam` roles and wiring them into the YAML format used by `agent_workflows/scripts/run_workflow.py`.

## What It Does

- Scans `.myteam/` for existing roles and skills
- Creates beginner-friendly `role.md` files in `.myteam/<role-path>/`
- Scaffolds `load.py` for new roles when one does not already exist
- Opens and saves workflow YAML in `agent_workflows/workflows/`
- Shows the exact runner command for the selected workflow

## Open It

1. Open [workflow_studio/Package.swift](/Users/sethfrandsen/Desktop/school/Winter-2026/401/workflow/workflow_studio/Package.swift) in Xcode.
2. Run the `WorkflowStudio` executable target.
3. Point the app at the repository root if it does not open there automatically.

## Notes

- The app is designed around the workflow contract already present in this repo.
- The current machine's Command Line Tools are mismatched with the installed Swift compiler, so local `swift build` / `swift test` verification is blocked until the Apple toolchain is aligned.
