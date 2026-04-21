import Foundation

public struct FrontMatter: Hashable, Sendable {
    public var name: String
    public var description: String

    public init(name: String = "", description: String = "") {
        self.name = name
        self.description = description
    }
}

public struct RoleDocument: Identifiable, Hashable, Sendable {
    public var path: String
    public var frontMatter: FrontMatter
    public var instructions: String

    public init(
        path: String,
        frontMatter: FrontMatter = FrontMatter(),
        instructions: String
    ) {
        self.path = path
        self.frontMatter = frontMatter
        self.instructions = instructions
    }

    public var id: String { path }

    public var displayName: String {
        if !frontMatter.name.isEmpty {
            return frontMatter.name
        }

        return path.split(separator: "/").last.map(String.init) ?? path
    }

    public var fileContents: String {
        let instructionBlock = instructions.trimmingCharacters(in: .whitespacesAndNewlines)

        return """
        ---
        name: "\(frontMatter.name.replacingOccurrences(of: "\"", with: "\\\""))"
        description: "\(frontMatter.description.replacingOccurrences(of: "\"", with: "\\\""))"
        ---

        \(instructionBlock)
        """
    }

    public static func starter(path: String = "learning-guide") -> RoleDocument {
        RoleDocument(
            path: path,
            frontMatter: FrontMatter(
                name: "Learning Guide",
                description: "Help beginners move through the workflow in plain language."
            ),
            instructions: """
            Own a beginner-friendly part of the workflow.

            Responsibilities:
            - Explain the work in plain language.
            - Keep the task small and concrete.
            - Point to the next step clearly.

            Handoffs:
            - Summarize what was completed.
            - State what the next role should do.

            Non-goals:
            - Do not assume the user knows the tooling.
            - Do not skip validation.
            """
        )
    }
}

public struct SkillDocument: Identifiable, Hashable, Sendable {
    public var path: String
    public var frontMatter: FrontMatter

    public init(path: String, frontMatter: FrontMatter = FrontMatter()) {
        self.path = path
        self.frontMatter = frontMatter
    }

    public var id: String { path }
}

public struct WorkflowDefaults: Hashable, Sendable {
    public var sandbox: String
    public var skills: [String]

    public init(sandbox: String = "workspace-write", skills: [String] = []) {
        self.sandbox = sandbox
        self.skills = skills
    }
}

public struct WorkflowStep: Identifiable, Hashable, Sendable {
    public var id: String
    public var role: String
    public var prompt: String

    public init(id: String, role: String = "", prompt: String = "") {
        self.id = id
        self.role = role
        self.prompt = prompt
    }
}

public struct WorkflowDocument: Identifiable, Hashable, Sendable {
    public var fileName: String
    public var title: String
    public var version: Int
    public var defaults: WorkflowDefaults
    public var steps: [WorkflowStep]

    public init(
        fileName: String,
        title: String,
        version: Int = 1,
        defaults: WorkflowDefaults = WorkflowDefaults(),
        steps: [WorkflowStep] = []
    ) {
        self.fileName = fileName
        self.title = title
        self.version = version
        self.defaults = defaults
        self.steps = steps
    }

    public var id: String { fileName }

    public static func starter(title: String = "Learning Workflow") -> WorkflowDocument {
        WorkflowDocument(
            fileName: "learning-workflow.yaml",
            title: title,
            defaults: WorkflowDefaults(
                sandbox: "workspace-write",
                skills: ["agent-workflows"]
            ),
            steps: [
                WorkflowStep(
                    id: "inspect",
                    role: "agent-workflows/inspector",
                    prompt: """
                    Inspect the project and explain the current state in plain language.

                    Focus on what the learner needs to understand before making changes.
                    """
                ),
                WorkflowStep(
                    id: "plan",
                    role: "agent-workflows/planner",
                    prompt: """
                    Turn the inspection into a short plan with concrete steps.

                    Keep the plan understandable for someone new to the repo.
                    """
                )
            ]
        )
    }
}

public enum RoleTemplate {
    public static func loadScript() -> String {
        """
        #!/usr/bin/env python3
        from __future__ import annotations

        from pathlib import Path

        from myteam.utils import explain_roles, explain_skills, explain_tools, get_active_myteam_root, list_roles, list_skills, list_tools, print_directory_tree, print_instructions


        def main() -> int:
            base = Path(__file__).resolve().parent
            myteam = get_active_myteam_root(base)

            print_instructions(base)
            print_directory_tree(myteam.parent)

            explain_roles()
            list_roles(base, myteam, [])

            explain_skills()
            list_skills(base, myteam, [])

            explain_tools()
            list_tools(base, myteam, [])

            return 0


        if __name__ == "__main__":
            raise SystemExit(main())
        """
    }
}

public enum WorkflowNaming {
    public static func slugify(_ value: String) -> String {
        let lowered = value.lowercased()
        let mapped = lowered.map { character -> Character in
            if character.isLetter || character.isNumber {
                return character
            }

            return "-"
        }

        let collapsed = String(mapped)
            .replacingOccurrences(of: "-+", with: "-", options: .regularExpression)
            .trimmingCharacters(in: CharacterSet(charactersIn: "-"))

        return collapsed.isEmpty ? "workflow" : collapsed
    }

    public static func workflowFileName(from title: String) -> String {
        "\(slugify(title)).yaml"
    }

    public static func stepID(from rolePath: String) -> String {
        let raw = rolePath.split(separator: "/").last.map(String.init) ?? "step"
        return slugify(raw)
    }
}
