import Testing
@testable import WorkflowStudioCore

@Test
func encodesAndDecodesWorkflowRoundTrip() throws {
    let workflow = WorkflowDocument(
        fileName: "teaching.yaml",
        title: "Teaching Workflow",
        defaults: WorkflowDefaults(
            sandbox: "workspace-write",
            skills: ["agent-workflows", "myteam-management"]
        ),
        steps: [
            WorkflowStep(
                id: "inspect",
                role: "agent-workflows/inspector",
                prompt: """
                Inspect the repository.

                Explain the current state clearly.
                """
            ),
            WorkflowStep(
                id: "plan",
                role: "agent-workflows/planner",
                prompt: "Create a short plan."
            )
        ]
    )

    let yaml = WorkflowYAML.encode(workflow)
    let decoded = WorkflowYAML.decode(fileName: workflow.fileName, title: workflow.title, text: yaml)

    #expect(decoded.version == 1)
    #expect(decoded.defaults.sandbox == "workspace-write")
    #expect(decoded.defaults.skills == ["agent-workflows", "myteam-management"])
    #expect(decoded.steps == workflow.steps)
}

@Test
func parsesExistingExampleWorkflow() throws {
    let text = """
    version: 1
    defaults:
      sandbox: workspace-write
      skills:
        - agent-workflows
    steps:
      - id: inspect
        role: agent-workflows/inspector
        prompt: |
          Inspect the repository and summarize it.

      - id: plan
        role: agent-workflows/planner
        prompt: |
          Propose a plan.
    """

    let decoded = WorkflowYAML.decode(fileName: "example.yaml", text: text)

    #expect(decoded.defaults.skills == ["agent-workflows"])
    #expect(decoded.steps.count == 2)
    #expect(decoded.steps[0].prompt.contains("summarize"))
    #expect(decoded.steps[1].role == "agent-workflows/planner")
}

@Test
func parsesRoleFrontMatter() throws {
    let text = """
    ---
    name: "Inspector"
    description: "Review the repo"
    ---

    Look through the repository.
    """

    let parsed = FrontMatterParser.parse(text)

    #expect(parsed.0.name == "Inspector")
    #expect(parsed.0.description == "Review the repo")
    #expect(parsed.1 == "Look through the repository.")
}
