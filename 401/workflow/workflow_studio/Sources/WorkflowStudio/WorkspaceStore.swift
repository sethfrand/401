import AppKit
import Foundation
import SwiftUI
import WorkflowStudioCore

@MainActor
final class WorkspaceStore: ObservableObject {
    @Published var workspaceURL: URL
    @Published var availableRoles: [RoleDocument] = []
    @Published var availableSkills: [SkillDocument] = []
    @Published var workflows: [WorkflowDocument] = []
    @Published var workspaceTree: [WorkspaceNode] = []

    @Published var roleDraft = RoleDocument.starter()
    @Published var workflowDraft = WorkflowDocument.starter()
    @Published var selectedRolePath: String?
    @Published var selectedWorkflowID: String?
    @Published var selectedWorkspacePath: String?
    @Published var selectedWorkspacePreviewTitle = ""
    @Published var selectedWorkspacePreviewPath = ""
    @Published var selectedWorkspacePreviewText = ""
    @Published var statusMessage = "Choose a role, wire it into a workflow, then save."

    init(workspaceURL: URL) {
        self.workspaceURL = workspaceURL
        loadWorkspace()
    }

    func chooseWorkspace() {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.allowsMultipleSelection = false
        panel.prompt = "Open Workspace"

        guard panel.runModal() == .OK, let url = panel.url else {
            return
        }

        workspaceURL = url
        loadWorkspace()
    }

    func loadWorkspace() {
        do {
            availableRoles = try loadRoles()
            availableSkills = try loadSkills()
            workflows = try loadWorkflows()
            workspaceTree = try loadWorkspaceTree()

            if let currentRole = availableRoles.first(where: { $0.path == selectedRolePath }) ?? availableRoles.first {
                selectRole(currentRole)
            } else {
                roleDraft = RoleDocument.starter()
                selectedRolePath = nil
            }

            if let currentWorkflow = workflows.first(where: { $0.id == selectedWorkflowID }) ?? workflows.first {
                selectWorkflow(currentWorkflow)
            } else {
                workflowDraft = WorkflowDocument.starter()
                selectedWorkflowID = nil
            }

            refreshWorkspacePreview()

            statusMessage = "Loaded \(availableRoles.count) roles and \(workflows.count) workflows from \(workspaceURL.lastPathComponent)."
        } catch {
            statusMessage = "Workspace load failed: \(error.localizedDescription)"
        }
    }

    func selectRole(_ role: RoleDocument) {
        selectedRolePath = role.path
        roleDraft = role
    }

    func selectWorkflow(_ workflow: WorkflowDocument) {
        selectedWorkflowID = workflow.id
        workflowDraft = workflow
    }

    func selectWorkspaceNode(_ node: WorkspaceNode) {
        selectedWorkspacePath = node.relativePath
        refreshWorkspacePreview()
    }

    func makeNewRole() {
        let suggestion = uniqueRolePath(base: "learning-guide")
        roleDraft = RoleDocument.starter(path: suggestion)
        selectedRolePath = nil
        statusMessage = "Editing a new role. Save to create .myteam/\(suggestion)."
    }

    func makeNewWorkflow() {
        var draft = WorkflowDocument.starter()
        draft.fileName = uniqueWorkflowFileName(base: WorkflowNaming.workflowFileName(from: draft.title))
        workflowDraft = draft
        selectedWorkflowID = nil
        statusMessage = "Editing a new workflow. Save to write agent_workflows/workflows/\(draft.fileName)."
    }

    func updateRoleDraftPath(_ value: String) {
        var draft = roleDraft
        draft.path = value
        roleDraft = draft
    }

    func updateRoleDraftName(_ value: String) {
        var draft = roleDraft
        draft.frontMatter.name = value
        roleDraft = draft
    }

    func updateRoleDraftDescription(_ value: String) {
        var draft = roleDraft
        draft.frontMatter.description = value
        roleDraft = draft
    }

    func updateRoleDraftInstructions(_ value: String) {
        var draft = roleDraft
        draft.instructions = value
        roleDraft = draft
    }

    func updateWorkflowDraftTitle(_ value: String) {
        var draft = workflowDraft
        draft.title = value
        workflowDraft = draft
    }

    func updateWorkflowDraftFileName(_ value: String) {
        var draft = workflowDraft
        draft.fileName = value
        workflowDraft = draft
    }

    func updateWorkflowDraftSandbox(_ value: String) {
        var draft = workflowDraft
        draft.defaults.sandbox = value
        workflowDraft = draft
    }

    func bindingForStep(at index: Int) -> Binding<WorkflowStep> {
        Binding(
            get: {
                guard self.workflowDraft.steps.indices.contains(index) else {
                    return WorkflowStep(id: "missing-step")
                }
                return self.workflowDraft.steps[index]
            },
            set: { updatedStep in
                var draft = self.workflowDraft
                guard draft.steps.indices.contains(index) else {
                    return
                }
                draft.steps[index] = updatedStep
                self.workflowDraft = draft
            }
        )
    }

    func addStep(using rolePath: String) {
        var newStep = WorkflowStep(
            id: uniqueStepID(base: WorkflowNaming.stepID(from: rolePath)),
            role: rolePath,
            prompt: """
            Explain what this step should do in plain language.

            Mention the expected output so the next step has a clean handoff.
            """
        )

        if let role = availableRoles.first(where: { $0.path == rolePath }), newStep.prompt.contains("Explain what this step") {
            newStep.prompt = """
            Use the `\(role.displayName)` role to move this workflow forward.

            Describe the exact action, the expected result, and what the next step needs.
            """
        }

        workflowDraft.steps.append(newStep)
        statusMessage = "Added \(newStep.id) to the workflow canvas."
    }

    func addEmptyStep() {
        workflowDraft.steps.append(
            WorkflowStep(
                id: uniqueStepID(base: "step"),
                prompt: """
                Describe the work for this step in plain language.
                """
            )
        )
    }

    func duplicateStep(_ stepID: String) {
        guard let index = workflowDraft.steps.firstIndex(where: { $0.id == stepID }) else {
            return
        }

        var duplicate = workflowDraft.steps[index]
        duplicate.id = uniqueStepID(base: "\(duplicate.id)-copy")
        workflowDraft.steps.insert(duplicate, at: index + 1)
    }

    func moveStep(_ stepID: String, direction: Int) {
        guard let index = workflowDraft.steps.firstIndex(where: { $0.id == stepID }) else {
            return
        }

        let destination = index + direction
        guard workflowDraft.steps.indices.contains(destination) else {
            return
        }

        let step = workflowDraft.steps.remove(at: index)
        workflowDraft.steps.insert(step, at: destination)
    }

    func removeStep(_ stepID: String) {
        workflowDraft.steps.removeAll { $0.id == stepID }
    }

    func toggleSkill(_ skillPath: String) {
        if workflowDraft.defaults.skills.contains(skillPath) {
            workflowDraft.defaults.skills.removeAll { $0 == skillPath }
        } else {
            workflowDraft.defaults.skills.append(skillPath)
            workflowDraft.defaults.skills.sort()
        }
    }

    func saveRole() {
        let path = normalizedRolePath(roleDraft.path)
        var draft = roleDraft
        draft.path = path

        guard !path.isEmpty else {
            statusMessage = "Role path cannot be empty."
            return
        }

        do {
            let roleDirectory = workspaceURL
                .appendingPathComponent(".myteam", isDirectory: true)
                .appendingPathComponent(path, isDirectory: true)

            try FileManager.default.createDirectory(
                at: roleDirectory,
                withIntermediateDirectories: true,
                attributes: nil
            )
            try draft.fileContents.write(to: roleDirectory.appendingPathComponent("role.md"), atomically: true, encoding: .utf8)

            let loadScriptURL = roleDirectory.appendingPathComponent("load.py")
            if !FileManager.default.fileExists(atPath: loadScriptURL.path) {
                try RoleTemplate.loadScript().write(to: loadScriptURL, atomically: true, encoding: .utf8)
            }

            selectedRolePath = path
            selectedWorkspacePath = ".myteam/\(path)/role.md"
            loadWorkspace()
            if let updatedRole = availableRoles.first(where: { $0.path == path }) {
                roleDraft = updatedRole
            }
            statusMessage = "Saved role to .myteam/\(path). You can inspect it with `myteam get role \(path)`."
        } catch {
            statusMessage = "Role save failed: \(error.localizedDescription)"
        }
    }

    func saveWorkflow() {
        var draft = workflowDraft
        let trimmedTitle = draft.title.trimmingCharacters(in: .whitespacesAndNewlines)
        draft.title = trimmedTitle.isEmpty ? "Workflow" : trimmedTitle
        draft.fileName = normalizedWorkflowFileName(draft.fileName, title: draft.title)

        do {
            let workflowsDirectory = workspaceURL
                .appendingPathComponent("agent_workflows", isDirectory: true)
                .appendingPathComponent("workflows", isDirectory: true)

            try FileManager.default.createDirectory(
                at: workflowsDirectory,
                withIntermediateDirectories: true,
                attributes: nil
            )
            let encoded = WorkflowYAML.encode(draft)
            try encoded.write(
                to: workflowsDirectory.appendingPathComponent(draft.fileName),
                atomically: true,
                encoding: .utf8
            )

            selectedWorkflowID = draft.id
            selectedWorkspacePath = "agent_workflows/workflows/\(draft.fileName)"
            loadWorkspace()
            if let updatedWorkflow = workflows.first(where: { $0.id == draft.id }) {
                workflowDraft = updatedWorkflow
            }
            statusMessage = "Saved workflow to agent_workflows/workflows/\(draft.fileName). Run it with the existing Python runner."
        } catch {
            statusMessage = "Workflow save failed: \(error.localizedDescription)"
        }
    }

    func runCommandPreview() -> String {
        """
        python3 agent_workflows/scripts/run_workflow.py agent_workflows/workflows/\(workflowDraft.fileName)
        """
    }

    func pendingWritePaths() -> [String] {
        var paths: [String] = []

        let normalizedRole = normalizedRolePath(roleDraft.path)
        if !normalizedRole.isEmpty {
            let roleBase = ".myteam/\(normalizedRole)"
            paths.append("\(roleBase)/role.md")
            if !relativePathExists("\(roleBase)/load.py") {
                paths.append("\(roleBase)/load.py")
            }
        }

        let workflowFile = normalizedWorkflowFileName(workflowDraft.fileName, title: workflowDraft.title)
        paths.append("agent_workflows/workflows/\(workflowFile)")

        return paths
    }

    private func loadRoles() throws -> [RoleDocument] {
        let root = workspaceURL.appendingPathComponent(".myteam", isDirectory: true)
        guard FileManager.default.fileExists(atPath: root.path) else {
            return []
        }

        let enumerator = FileManager.default.enumerator(
            at: root,
            includingPropertiesForKeys: [.isRegularFileKey],
            options: [.skipsHiddenFiles]
        )

        var roles: [RoleDocument] = []
        while let fileURL = enumerator?.nextObject() as? URL {
            guard ["role.md", "ROLE.md"].contains(fileURL.lastPathComponent) else {
                continue
            }

            let directory = fileURL.deletingLastPathComponent()
            let relativePath = directory.path
                .replacingOccurrences(of: root.path, with: "")
                .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            if relativePath.isEmpty {
                continue
            }

            let text = try String(contentsOf: fileURL, encoding: .utf8)
            let (frontMatter, instructions) = FrontMatterParser.parse(text)
            roles.append(
                RoleDocument(
                    path: relativePath,
                    frontMatter: frontMatter,
                    instructions: instructions
                )
            )
        }

        return roles.sorted { $0.path < $1.path }
    }

    private func loadSkills() throws -> [SkillDocument] {
        let root = workspaceURL.appendingPathComponent(".myteam", isDirectory: true)
        guard FileManager.default.fileExists(atPath: root.path) else {
            return []
        }

        let enumerator = FileManager.default.enumerator(
            at: root,
            includingPropertiesForKeys: [.isRegularFileKey],
            options: [.skipsHiddenFiles]
        )

        var skills: [SkillDocument] = []
        while let fileURL = enumerator?.nextObject() as? URL {
            guard ["skill.md", "SKILL.md"].contains(fileURL.lastPathComponent) else {
                continue
            }

            let directory = fileURL.deletingLastPathComponent()
            let relativePath = directory.path
                .replacingOccurrences(of: root.path, with: "")
                .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            if relativePath.isEmpty {
                continue
            }
            let text = try String(contentsOf: fileURL, encoding: .utf8)
            let (frontMatter, _) = FrontMatterParser.parse(text)
            skills.append(SkillDocument(path: relativePath, frontMatter: frontMatter))
        }

        return skills.sorted { $0.path < $1.path }
    }

    private func loadWorkflows() throws -> [WorkflowDocument] {
        let root = workspaceURL
            .appendingPathComponent("agent_workflows", isDirectory: true)
            .appendingPathComponent("workflows", isDirectory: true)

        guard FileManager.default.fileExists(atPath: root.path) else {
            return []
        }

        let fileURLs = try FileManager.default.contentsOfDirectory(
            at: root,
            includingPropertiesForKeys: nil
        )
            .filter { $0.pathExtension == "yaml" || $0.pathExtension == "yml" }
            .sorted { $0.lastPathComponent < $1.lastPathComponent }

        return try fileURLs.map { url in
            let text = try String(contentsOf: url, encoding: .utf8)
            return WorkflowYAML.decode(fileName: url.lastPathComponent, text: text)
        }
    }

    private func loadWorkspaceTree() throws -> [WorkspaceNode] {
        let interestingRoots = [".myteam", "agent_workflows"]
        var nodes: [WorkspaceNode] = []

        for path in interestingRoots {
            let url = workspaceURL.appendingPathComponent(path, isDirectory: true)
            guard FileManager.default.fileExists(atPath: url.path) else {
                continue
            }

            nodes.append(try buildWorkspaceNode(at: url))
        }

        return nodes
    }

    private func buildWorkspaceNode(at url: URL) throws -> WorkspaceNode {
        var isDirectory: ObjCBool = false
        FileManager.default.fileExists(atPath: url.path, isDirectory: &isDirectory)

        let relativePath = url.path
            .replacingOccurrences(of: workspaceURL.path, with: "")
            .trimmingCharacters(in: CharacterSet(charactersIn: "/"))

        if !isDirectory.boolValue {
            return WorkspaceNode(
                name: url.lastPathComponent,
                relativePath: relativePath,
                isDirectory: false,
                children: nil
            )
        }

        let childURLs = try FileManager.default.contentsOfDirectory(
            at: url,
            includingPropertiesForKeys: [.isDirectoryKey],
            options: [.skipsHiddenFiles]
        )
            .sorted { lhs, rhs in
                let lhsIsDirectory = (try? lhs.resourceValues(forKeys: [.isDirectoryKey]).isDirectory) ?? false
                let rhsIsDirectory = (try? rhs.resourceValues(forKeys: [.isDirectoryKey]).isDirectory) ?? false
                if lhsIsDirectory != rhsIsDirectory {
                    return lhsIsDirectory && !rhsIsDirectory
                }
                return lhs.lastPathComponent.localizedCaseInsensitiveCompare(rhs.lastPathComponent) == .orderedAscending
            }

        let children = try childURLs.map(buildWorkspaceNode)

        return WorkspaceNode(
            name: url.lastPathComponent,
            relativePath: relativePath,
            isDirectory: true,
            children: children
        )
    }

    private func refreshWorkspacePreview() {
        guard
            let selectedWorkspacePath,
            let node = findWorkspaceNode(path: selectedWorkspacePath, in: workspaceTree)
        else {
            selectedWorkspacePreviewTitle = ""
            selectedWorkspacePreviewPath = ""
            selectedWorkspacePreviewText = ""
            return
        }

        selectedWorkspacePreviewTitle = node.name
        selectedWorkspacePreviewPath = node.relativePath

        let fullURL = workspaceURL.appendingPathComponent(node.relativePath)
        if node.isDirectory {
            let childLines = (node.children ?? []).map { child in
                "\(child.isDirectory ? "folder" : "file")  \(child.name)"
            }
            selectedWorkspacePreviewText = childLines.isEmpty
                ? "Empty folder"
                : childLines.joined(separator: "\n")
            return
        }

        if let text = try? String(contentsOf: fullURL, encoding: .utf8) {
            selectedWorkspacePreviewText = text
        } else {
            selectedWorkspacePreviewText = "This file could not be read as UTF-8 text."
        }
    }

    private func findWorkspaceNode(path: String, in nodes: [WorkspaceNode]) -> WorkspaceNode? {
        for node in nodes {
            if node.relativePath == path {
                return node
            }

            if let children = node.children, let match = findWorkspaceNode(path: path, in: children) {
                return match
            }
        }

        return nil
    }

    private func relativePathExists(_ path: String) -> Bool {
        FileManager.default.fileExists(atPath: workspaceURL.appendingPathComponent(path).path)
    }

    private func normalizedRolePath(_ rawPath: String) -> String {
        rawPath
            .split(separator: "/")
            .map { WorkflowNaming.slugify(String($0)) }
            .filter { !$0.isEmpty }
            .joined(separator: "/")
    }

    private func normalizedWorkflowFileName(_ rawFileName: String, title: String) -> String {
        let base = rawFileName.trimmingCharacters(in: .whitespacesAndNewlines)
        if !base.isEmpty {
            return base.hasSuffix(".yaml") ? base : "\(base).yaml"
        }
        return WorkflowNaming.workflowFileName(from: title)
    }

    private func uniqueRolePath(base: String) -> String {
        var candidate = normalizedRolePath(base)
        var suffix = 2

        while availableRoles.contains(where: { $0.path == candidate }) {
            candidate = "\(normalizedRolePath(base))-\(suffix)"
            suffix += 1
        }

        return candidate
    }

    private func uniqueWorkflowFileName(base: String) -> String {
        let stem = base.replacingOccurrences(of: ".yaml", with: "")
        var candidate = "\(stem).yaml"
        var suffix = 2

        while workflows.contains(where: { $0.fileName == candidate }) {
            candidate = "\(stem)-\(suffix).yaml"
            suffix += 1
        }

        return candidate
    }

    private func uniqueStepID(base: String) -> String {
        let stem = WorkflowNaming.slugify(base)
        var candidate = stem
        var suffix = 2

        while workflowDraft.steps.contains(where: { $0.id == candidate }) {
            candidate = "\(stem)-\(suffix)"
            suffix += 1
        }

        return candidate
    }
}

struct WorkspaceNode: Identifiable, Hashable {
    let name: String
    let relativePath: String
    let isDirectory: Bool
    let children: [WorkspaceNode]?

    var id: String { relativePath }
}
