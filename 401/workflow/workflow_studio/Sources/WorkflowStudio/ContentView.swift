import SwiftUI
import WorkflowStudioCore

private enum StudioTab: Hashable {
    case builder
    case codex
    case preview
}

private enum BuilderEditorTab: Hashable {
    case workflow
    case role
    case yaml
}

struct ContentView: View {
    @StateObject private var store = WorkspaceStore(
        workspaceURL: URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
    )
    @StateObject private var codexStore = CodexConsoleStore()
    @StateObject private var previewStore = PreviewStore()

    @State private var selectedTab: StudioTab = .builder
    @State private var selectedEditorTab: BuilderEditorTab = .workflow
    @State private var rolePathText = ""
    @State private var roleNameText = ""
    @State private var roleDescriptionText = ""
    @State private var roleInstructionsText = ""
    @State private var workflowTitleText = ""
    @State private var workflowFileNameText = ""
    @State private var workflowSandboxText = "workspace-write"

    var body: some View {
        VStack(spacing: 0) {
            ideToolbar
            Divider()

            contentArea

            Divider()
            statusBar
        }
        .background(Color(nsColor: .windowBackgroundColor))
        .onAppear {
            syncStoresFromWorkspace()
            syncRoleEditorFromStore()
            syncWorkflowEditorFromStore()
        }
        .onChange(of: store.workspaceURL) {
            syncStoresFromWorkspace()
        }
        .onChange(of: store.selectedWorkflowID) {
            codexStore.suggestPrompt(for: store.workflowDraft)
            syncWorkflowEditorFromStore()
        }
        .onChange(of: store.selectedRolePath) {
            syncRoleEditorFromStore()
        }
        .onChange(of: rolePathText) {
            store.updateRoleDraftPath(rolePathText)
        }
        .onChange(of: roleNameText) {
            store.updateRoleDraftName(roleNameText)
        }
        .onChange(of: roleDescriptionText) {
            store.updateRoleDraftDescription(roleDescriptionText)
        }
        .onChange(of: roleInstructionsText) {
            store.updateRoleDraftInstructions(roleInstructionsText)
        }
        .onChange(of: workflowTitleText) {
            store.updateWorkflowDraftTitle(workflowTitleText)
        }
        .onChange(of: workflowFileNameText) {
            store.updateWorkflowDraftFileName(workflowFileNameText)
        }
        .onChange(of: workflowSandboxText) {
            store.updateWorkflowDraftSandbox(workflowSandboxText)
        }
    }

    private var ideToolbar: some View {
        VStack(spacing: 0) {
            HStack(spacing: 12) {
                Text("Workflow Studio")
                    .font(.system(size: 15, weight: .bold, design: .rounded))

                Divider()
                    .frame(height: 18)

                Picker("Workspace Mode", selection: $selectedTab) {
                    Text("Builder").tag(StudioTab.builder)
                    Text("Codex").tag(StudioTab.codex)
                    Text("Preview").tag(StudioTab.preview)
                }
                .pickerStyle(.segmented)
                .frame(width: 330)

                Divider()
                    .frame(height: 18)

                Text(store.workspaceURL.lastPathComponent)
                    .font(.system(size: 12, weight: .semibold, design: .monospaced))
                    .padding(.horizontal, 8)
                    .padding(.vertical, 4)
                    .background(
                        RoundedRectangle(cornerRadius: 6)
                            .fill(Color(nsColor: .textBackgroundColor))
                    )

                Spacer()

                ToolbarButton(title: "Open", systemImage: "folder") {
                    store.chooseWorkspace()
                    syncStoresFromWorkspace()
                }

                ToolbarButton(title: "Reload", systemImage: "arrow.clockwise") {
                    store.loadWorkspace()
                    syncStoresFromWorkspace()
                }

                ToolbarButton(title: "Save Role", systemImage: "person.crop.square") {
                    store.saveRole()
                }

                ToolbarButton(title: "Save Workflow", systemImage: "square.stack.3d.down.right") {
                    store.saveWorkflow()
                    codexStore.suggestPrompt(for: store.workflowDraft)
                }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 10)

            HStack(spacing: 12) {
                CounterBadge(title: "Roles", value: store.availableRoles.count)
                CounterBadge(title: "Skills", value: store.availableSkills.count)
                CounterBadge(title: "Workflows", value: store.workflows.count)
                Spacer()
                Text(store.workspaceURL.path)
                    .font(.system(size: 11, weight: .medium, design: .monospaced))
                    .foregroundStyle(.secondary)
                    .textSelection(.enabled)
            }
            .padding(.horizontal, 14)
            .padding(.bottom, 10)
        }
        .background(Color(nsColor: .controlBackgroundColor))
    }

    @ViewBuilder
    private var contentArea: some View {
        switch selectedTab {
        case .builder:
            builderTab
        case .codex:
            codexTab
        case .preview:
            previewTab
        }
    }

    private var builderTab: some View {
        HSplitView {
            navigatorSidebar
                .frame(minWidth: 280, idealWidth: 320)

            VStack(spacing: 0) {
                editorTabBar
                Divider()
                builderEditorContent
            }
            .frame(minWidth: 620, idealWidth: 760)

            inspectorSidebar
                .frame(minWidth: 360, idealWidth: 420)
        }
    }

    private var navigatorSidebar: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                SidebarPane(title: "Navigator", subtitle: "Roles, workflows, and project files") {
                    HStack(spacing: 8) {
                        Button("New Role") {
                            store.makeNewRole()
                            selectedEditorTab = .role
                        }
                        .buttonStyle(.borderedProminent)

                        Button("New Workflow") {
                            store.makeNewWorkflow()
                            codexStore.suggestPrompt(for: store.workflowDraft)
                            selectedEditorTab = .workflow
                        }
                        .buttonStyle(.bordered)
                    }
                }

                SidebarPane(title: "Roles", subtitle: ".myteam") {
                    if store.availableRoles.isEmpty {
                        SidebarEmpty(message: "No roles yet")
                    } else {
                        ForEach(store.availableRoles) { role in
                            SidebarRow(
                                icon: "person.text.rectangle",
                                title: role.displayName,
                                subtitle: role.path,
                                isSelected: store.selectedRolePath == role.path,
                                accent: .orange
                            ) {
                                store.selectRole(role)
                                selectedEditorTab = .role
                            } trailing: {
                                Button {
                                    store.addStep(using: role.path)
                                    selectedEditorTab = .workflow
                                } label: {
                                    Image(systemName: "plus.circle")
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                }

                SidebarPane(title: "Workflows", subtitle: "agent_workflows/workflows") {
                    if store.workflows.isEmpty {
                        SidebarEmpty(message: "No workflow files yet")
                    } else {
                        ForEach(store.workflows) { workflow in
                            SidebarRow(
                                icon: "square.stack.3d.down.right",
                                title: workflow.title,
                                subtitle: workflow.fileName,
                                isSelected: store.selectedWorkflowID == workflow.id,
                                accent: .blue
                            ) {
                                store.selectWorkflow(workflow)
                                codexStore.suggestPrompt(for: workflow)
                                selectedEditorTab = .workflow
                            } trailing: {
                                Text("\(workflow.steps.count)")
                                    .font(.system(size: 11, weight: .semibold, design: .monospaced))
                                    .foregroundStyle(.secondary)
                            }
                        }
                    }
                }

                SidebarPane(title: "Files", subtitle: "Workspace tree") {
                    if store.workspaceTree.isEmpty {
                        SidebarEmpty(message: "No files indexed yet")
                    } else {
                        OutlineGroup(store.workspaceTree, children: \.children) { node in
                            WorkspaceNodeRow(
                                node: node,
                                isSelected: store.selectedWorkspacePath == node.relativePath,
                                onSelect: { store.selectWorkspaceNode(node) }
                            )
                        }
                    }
                }
            }
            .padding(12)
        }
        .background(Color(nsColor: .underPageBackgroundColor))
    }

    private var editorTabBar: some View {
        HStack(spacing: 0) {
            IDETabButton(
                title: workflowTabLabel,
                isSelected: selectedEditorTab == .workflow
            ) {
                selectedEditorTab = .workflow
            }

            IDETabButton(
                title: roleTabLabel,
                isSelected: selectedEditorTab == .role
            ) {
                selectedEditorTab = .role
            }

            IDETabButton(
                title: "workflow.yaml",
                isSelected: selectedEditorTab == .yaml
            ) {
                selectedEditorTab = .yaml
            }

            Spacer()
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 8)
        .background(Color(nsColor: .controlBackgroundColor))
    }

    @ViewBuilder
    private var builderEditorContent: some View {
        switch selectedEditorTab {
        case .workflow:
            workflowEditor
        case .role:
            roleEditor
        case .yaml:
            yamlEditor
        }
    }

    private var workflowEditor: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                EditorPane(title: "Workflow Settings", caption: "Configure the saved file and runtime defaults.") {
                    HStack(alignment: .top, spacing: 16) {
                        VStack(alignment: .leading, spacing: 10) {
                            IDELabel("Title")
                            TextField("Workflow title", text: $workflowTitleText)
                                .textFieldStyle(.roundedBorder)
                        }

                        VStack(alignment: .leading, spacing: 10) {
                            IDELabel("File")
                            TextField("learning-workflow.yaml", text: $workflowFileNameText)
                                .textFieldStyle(.roundedBorder)
                        }
                    }

                    VStack(alignment: .leading, spacing: 10) {
                        IDELabel("Sandbox")
                        Picker("Sandbox", selection: $workflowSandboxText) {
                            Text("workspace-write").tag("workspace-write")
                            Text("read-only").tag("read-only")
                            Text("danger-full-access").tag("danger-full-access")
                        }
                        .labelsHidden()
                        .pickerStyle(.segmented)
                    }

                    VStack(alignment: .leading, spacing: 10) {
                        IDELabel("Shared Skills")
                        if store.availableSkills.isEmpty {
                            InlineNotice(text: "No skills found in `.myteam`.")
                        } else {
                            FlowLayout(spacing: 8) {
                                ForEach(store.availableSkills) { skill in
                                    let isSelected = store.workflowDraft.defaults.skills.contains(skill.path)
                                    SkillChip(
                                        title: skill.frontMatter.name.isEmpty ? skill.path : skill.frontMatter.name,
                                        subtitle: skill.path,
                                        isSelected: isSelected
                                    ) {
                                        store.toggleSkill(skill.path)
                                    }
                                }
                            }
                        }
                    }
                }

                EditorPane(title: "Workflow Steps", caption: "Each card becomes one sequential workflow step.") {
                    HStack {
                        Button("Add Empty Step") {
                            store.addEmptyStep()
                        }
                        .buttonStyle(.bordered)

                        Spacer()

                        Text("\(store.workflowDraft.steps.count) step\(store.workflowDraft.steps.count == 1 ? "" : "s")")
                            .font(.system(size: 11, weight: .semibold, design: .monospaced))
                            .foregroundStyle(.secondary)
                    }

                    if store.workflowDraft.steps.isEmpty {
                        IDEEmptyState(
                            title: "No steps yet",
                            message: "Add a role from the navigator or create an empty step."
                        )
                    } else {
                        VStack(spacing: 12) {
                            ForEach(Array(store.workflowDraft.steps.enumerated()), id: \.element.id) { index, step in
                                WorkflowStepCard(
                                    step: store.bindingForStep(at: index),
                                    roleChoices: store.availableRoles,
                                    onDuplicate: { store.duplicateStep(step.id) },
                                    onMoveUp: { store.moveStep(step.id, direction: -1) },
                                    onMoveDown: { store.moveStep(step.id, direction: 1) },
                                    onDelete: { store.removeStep(step.id) }
                                )
                            }
                        }
                    }
                }
            }
            .padding(14)
        }
        .background(Color(nsColor: .windowBackgroundColor))
    }

    private var roleEditor: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                EditorPane(title: "Role Definition", caption: "Edit the role the app will save under `.myteam`.") {
                    HStack(alignment: .top, spacing: 16) {
                        VStack(alignment: .leading, spacing: 10) {
                            IDELabel("Path")
                            TextField("learning-guide", text: $rolePathText)
                                .textFieldStyle(.roundedBorder)
                        }

                        VStack(alignment: .leading, spacing: 10) {
                            IDELabel("Name")
                            TextField("Learning Guide", text: $roleNameText)
                                .textFieldStyle(.roundedBorder)
                        }
                    }

                    VStack(alignment: .leading, spacing: 10) {
                        IDELabel("Description")
                        TextField("Explain what this role is for", text: $roleDescriptionText)
                            .textFieldStyle(.roundedBorder)
                    }

                    VStack(alignment: .leading, spacing: 10) {
                        IDELabel("Instructions")
                        CodeEditor(text: $roleInstructionsText, minHeight: 320)
                    }
                }

                EditorPane(title: "Role Command", caption: "Preview the `myteam` command for the selected role.") {
                    CodeBlock(text: "myteam get role \(store.roleDraft.path)")
                        .frame(minHeight: 90)
                }
            }
            .padding(14)
        }
        .background(Color(nsColor: .windowBackgroundColor))
    }

    private var yamlEditor: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                EditorPane(title: "Workflow YAML", caption: "Raw output written to the workflow file.") {
                    CodeBlock(text: WorkflowYAML.encode(store.workflowDraft))
                        .frame(minHeight: 400)
                }

                EditorPane(title: "Runner Command", caption: "Command used by the workflow runner.") {
                    CodeBlock(text: store.runCommandPreview())
                        .frame(minHeight: 90)
                }
            }
            .padding(14)
        }
        .background(Color(nsColor: .windowBackgroundColor))
    }

    private var inspectorSidebar: some View {
        VSplitView {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    InspectorPane(title: "Selection") {
                        KeyValueRow(label: "Workflow", value: store.workflowDraft.fileName)
                        KeyValueRow(label: "Role", value: store.roleDraft.path.isEmpty ? "None" : store.roleDraft.path)
                        KeyValueRow(label: "Steps", value: "\(store.workflowDraft.steps.count)")
                    }

                    InspectorPane(title: "Pending Writes") {
                        ForEach(store.pendingWritePaths(), id: \.self) { path in
                            HStack(alignment: .top, spacing: 8) {
                                Image(systemName: "doc")
                                    .foregroundStyle(.secondary)
                                Text(path)
                                    .font(.system(size: 11, weight: .medium, design: .monospaced))
                                    .textSelection(.enabled)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(8)
                            .background(
                                RoundedRectangle(cornerRadius: 8)
                                    .fill(Color(nsColor: .textBackgroundColor))
                            )
                        }
                    }
                }
                .padding(12)
            }
            .frame(minHeight: 220)

            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    InspectorPane(title: "Selected File") {
                        if store.selectedWorkspacePreviewTitle.isEmpty {
                            IDEEmptyState(
                                title: "No file selected",
                                message: "Choose a file in the navigator to inspect it here."
                            )
                        } else {
                            Text(store.selectedWorkspacePreviewTitle)
                                .font(.headline)
                            if !store.selectedWorkspacePreviewPath.isEmpty {
                                Text(store.selectedWorkspacePreviewPath)
                                    .font(.system(size: 11, weight: .medium, design: .monospaced))
                                    .foregroundStyle(.secondary)
                                    .textSelection(.enabled)
                            }

                            if previewStore.canPreviewPath(store.selectedWorkspacePreviewPath) {
                                Button("Open In Preview") {
                                    previewStore.loadWorkspacePath(store.selectedWorkspacePreviewPath, in: store.workspaceURL)
                                    selectedTab = .preview
                                }
                                .buttonStyle(.bordered)
                            }

                            CodeBlock(text: store.selectedWorkspacePreviewText)
                                .frame(minHeight: 260)
                        }
                    }
                }
                .padding(12)
            }
        }
        .background(Color(nsColor: .underPageBackgroundColor))
    }

    private var codexTab: some View {
        HSplitView {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    SidebarPane(title: "Run Targets", subtitle: "Use the workflow runner or call Codex directly.") {
                        ToolbarButton(title: "Run Workflow", systemImage: "play.fill") {
                            codexStore.runWorkflow(store.workflowDraft, in: store.workspaceURL)
                        }

                        ToolbarButton(title: "Run Prompt", systemImage: "paperplane.fill") {
                            codexStore.runCodexPrompt(in: store.workspaceURL)
                        }

                        ToolbarButton(title: "Stop", systemImage: "stop.fill") {
                            codexStore.stop()
                        }
                    }

                    SidebarPane(title: "Selected Workflow", subtitle: "Current runner target") {
                        Text(store.workflowDraft.fileName)
                            .font(.system(size: 12, weight: .semibold, design: .monospaced))
                    }

                    SidebarPane(title: "Prompt Presets", subtitle: "Quick ways to seed the direct Codex prompt.") {
                        PromptListButton(title: "Build Next Feature") {
                            codexStore.prompt = """
                            Build the next useful feature for this project using the current workspace team and files.

                            Explain what you changed and what I should test next.
                            """
                        }

                        PromptListButton(title: "Fix Important Bug") {
                            codexStore.prompt = """
                            Find the most important bug in this project, fix it safely, and explain how to test the fix.
                            """
                        }

                        PromptListButton(title: "Review Project") {
                            codexStore.prompt = """
                            Review the current project, identify the biggest risks, and propose the next best step.
                            """
                        }
                    }
                }
                .padding(12)
            }
            .frame(minWidth: 250, idealWidth: 280)
            .background(Color(nsColor: .underPageBackgroundColor))

            VSplitView {
                EditorPane(title: "Prompt", caption: "Used when you run `codex exec` directly.") {
                    CodeEditor(text: $codexStore.prompt, minHeight: 220)
                }
                .frame(minHeight: 220)

                EditorPane(title: "Console", caption: codexStore.statusMessage) {
                    CodeBlock(text: codexStore.consoleOutput.isEmpty ? "No output yet." : codexStore.consoleOutput)
                        .frame(minHeight: 360)

                    IDELabel("Last command")
                    CodeBlock(text: codexStore.lastCommand)
                        .frame(minHeight: 80)
                }
            }
            .padding(12)
        }
        .onAppear {
            codexStore.suggestPrompt(for: store.workflowDraft)
        }
    }

    private var previewTab: some View {
        HSplitView {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    SidebarPane(title: "Preview Source", subtitle: "Load a local file or localhost URL.") {
                        IDELabel("Address")
                        TextField("index.html or http://localhost:3000", text: $previewStore.address)
                            .textFieldStyle(.roundedBorder)

                        HStack(spacing: 8) {
                            Button("Load") {
                                previewStore.load(in: store.workspaceURL)
                            }
                            .buttonStyle(.borderedProminent)

                            Button("Reload") {
                                previewStore.reload()
                            }
                            .buttonStyle(.bordered)
                        }

                        HStack(spacing: 8) {
                            Button("Use Selected File") {
                                if let path = store.selectedWorkspacePath {
                                    previewStore.loadWorkspacePath(path, in: store.workspaceURL)
                                }
                            }
                            .buttonStyle(.bordered)
                            .disabled(store.selectedWorkspacePath == nil)

                            Button("Use localhost:3000") {
                                previewStore.address = "http://localhost:3000"
                                previewStore.load(in: store.workspaceURL)
                            }
                            .buttonStyle(.bordered)
                        }
                    }

                    SidebarPane(title: "Suggested Targets", subtitle: "Likely previewable workspace outputs.") {
                        ForEach(previewStore.suggestedTargets(from: store.workspaceTree), id: \.self) { target in
                            PromptListButton(title: target) {
                                previewStore.address = target
                                previewStore.load(in: store.workspaceURL)
                            }
                        }
                    }
                }
                .padding(12)
            }
            .frame(minWidth: 280, idealWidth: 320)
            .background(Color(nsColor: .underPageBackgroundColor))

            EditorPane(title: "Live Preview", caption: previewStore.statusMessage) {
                if let target = previewStore.currentTarget {
                    WebPreview(target: target, reloadToken: previewStore.reloadToken)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else {
                    IDEEmptyState(
                        title: "No preview loaded",
                        message: "Load a local HTML file or a localhost URL to see the end product."
                    )
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                }
            }
            .padding(12)
        }
    }

    private var statusBar: some View {
        HStack(spacing: 10) {
            Image(systemName: "circle.fill")
                .font(.system(size: 7))
                .foregroundStyle(statusColor)
            Text(statusText)
                .font(.system(size: 12, weight: .medium))
            Spacer()
            Text(selectedTabLabel)
                .font(.system(size: 11, weight: .semibold, design: .monospaced))
                .foregroundStyle(.secondary)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(Color(nsColor: .controlBackgroundColor))
    }

    private var statusText: String {
        switch selectedTab {
        case .builder:
            return store.statusMessage
        case .codex:
            return codexStore.statusMessage
        case .preview:
            return previewStore.statusMessage
        }
    }

    private var statusColor: Color {
        switch selectedTab {
        case .builder:
            return .mint
        case .codex:
            return codexStore.isRunning ? .orange : .blue
        case .preview:
            return .purple
        }
    }

    private var selectedTabLabel: String {
        switch selectedTab {
        case .builder: return "builder"
        case .codex: return "codex"
        case .preview: return "preview"
        }
    }

    private var workflowTabLabel: String {
        let name = store.workflowDraft.fileName.isEmpty ? "workflow" : store.workflowDraft.fileName
        return name
    }

    private var roleTabLabel: String {
        let name = store.roleDraft.path.isEmpty ? "role" : store.roleDraft.path
        return name
    }

    private func syncStoresFromWorkspace() {
        codexStore.suggestPrompt(for: store.workflowDraft)
        previewStore.suggestDefaultTarget(from: store.workspaceTree)
    }

    private func syncRoleEditorFromStore() {
        rolePathText = store.roleDraft.path
        roleNameText = store.roleDraft.frontMatter.name
        roleDescriptionText = store.roleDraft.frontMatter.description
        roleInstructionsText = store.roleDraft.instructions
    }

    private func syncWorkflowEditorFromStore() {
        workflowTitleText = store.workflowDraft.title
        workflowFileNameText = store.workflowDraft.fileName
        workflowSandboxText = store.workflowDraft.defaults.sandbox
    }
}

private struct ToolbarButton: View {
    let title: String
    let systemImage: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Label(title, systemImage: systemImage)
                .font(.system(size: 12, weight: .semibold))
        }
        .buttonStyle(.bordered)
        .controlSize(.small)
    }
}

private struct CounterBadge: View {
    let title: String
    let value: Int

    var body: some View {
        HStack(spacing: 6) {
            Text(title.uppercased())
                .font(.system(size: 10, weight: .bold, design: .monospaced))
                .foregroundStyle(.secondary)
            Text("\(value)")
                .font(.system(size: 11, weight: .bold, design: .monospaced))
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 5)
        .background(
            Capsule()
                .fill(Color(nsColor: .textBackgroundColor))
        )
    }
}

private struct SidebarPane<Content: View>: View {
    let title: String
    let subtitle: String
    let content: Content

    init(title: String, subtitle: String, @ViewBuilder content: () -> Content) {
        self.title = title
        self.subtitle = subtitle
        self.content = content()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(title.uppercased())
                .font(.system(size: 10, weight: .bold, design: .monospaced))
                .foregroundStyle(.secondary)
            Text(subtitle)
                .font(.system(size: 12))
                .foregroundStyle(.secondary)
            content
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(10)
        .background(
            RoundedRectangle(cornerRadius: 10)
                .fill(Color(nsColor: .controlBackgroundColor))
        )
    }
}

private struct EditorPane<Content: View>: View {
    let title: String
    let caption: String
    let content: Content

    init(title: String, caption: String, @ViewBuilder content: () -> Content) {
        self.title = title
        self.caption = caption
        self.content = content()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text(title)
                    .font(.headline)
                Spacer()
                Text(caption)
                    .font(.system(size: 11))
                    .foregroundStyle(.secondary)
            }
            content
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .padding(14)
        .background(
            RoundedRectangle(cornerRadius: 12)
                .fill(Color(nsColor: .controlBackgroundColor))
        )
    }
}

private struct InspectorPane<Content: View>: View {
    let title: String
    let content: Content

    init(title: String, @ViewBuilder content: () -> Content) {
        self.title = title
        self.content = content()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(title.uppercased())
                .font(.system(size: 10, weight: .bold, design: .monospaced))
                .foregroundStyle(.secondary)
            content
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(10)
        .background(
            RoundedRectangle(cornerRadius: 10)
                .fill(Color(nsColor: .controlBackgroundColor))
        )
    }
}

private struct IDELabel: View {
    let text: String

    init(_ text: String) {
        self.text = text
    }

    var body: some View {
        Text(text.uppercased())
            .font(.system(size: 10, weight: .bold, design: .monospaced))
            .foregroundStyle(.secondary)
    }
}

private struct IDETabButton: View {
    let title: String
    let isSelected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(title)
                .font(.system(size: 12, weight: .medium))
                .lineLimit(1)
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .background(
                    RoundedRectangle(cornerRadius: 8)
                        .fill(isSelected ? Color(nsColor: .textBackgroundColor) : Color.clear)
                )
                .overlay(
                    RoundedRectangle(cornerRadius: 8)
                        .stroke(isSelected ? Color.black.opacity(0.12) : Color.clear, lineWidth: 1)
                )
        }
        .buttonStyle(.plain)
    }
}

private struct SidebarRow<Trailing: View>: View {
    let icon: String
    let title: String
    let subtitle: String
    let isSelected: Bool
    let accent: Color
    let action: () -> Void
    let trailing: Trailing

    init(
        icon: String,
        title: String,
        subtitle: String,
        isSelected: Bool,
        accent: Color,
        action: @escaping () -> Void,
        @ViewBuilder trailing: () -> Trailing
    ) {
        self.icon = icon
        self.title = title
        self.subtitle = subtitle
        self.isSelected = isSelected
        self.accent = accent
        self.action = action
        self.trailing = trailing()
    }

    var body: some View {
        Button(action: action) {
            HStack(spacing: 10) {
                Image(systemName: icon)
                    .foregroundStyle(accent)
                    .frame(width: 16)

                VStack(alignment: .leading, spacing: 2) {
                    Text(title)
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(.primary)
                        .lineLimit(1)
                    Text(subtitle)
                        .font(.system(size: 11, weight: .medium, design: .monospaced))
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }

                Spacer()
                trailing
                    .foregroundStyle(.secondary)
            }
            .padding(.horizontal, 8)
            .padding(.vertical, 7)
            .background(
                RoundedRectangle(cornerRadius: 8)
                    .fill(isSelected ? accent.opacity(0.12) : Color.clear)
            )
        }
        .buttonStyle(.plain)
    }
}

private struct SidebarEmpty: View {
    let message: String

    var body: some View {
        Text(message)
            .font(.system(size: 12))
            .foregroundStyle(.secondary)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(8)
            .background(
                RoundedRectangle(cornerRadius: 8)
                    .fill(Color(nsColor: .textBackgroundColor))
            )
    }
}

private struct InlineNotice: View {
    let text: String

    var body: some View {
        Text(text)
            .font(.system(size: 12))
            .foregroundStyle(.secondary)
            .padding(8)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(
                RoundedRectangle(cornerRadius: 8)
                    .fill(Color(nsColor: .textBackgroundColor))
            )
    }
}

private struct KeyValueRow: View {
    let label: String
    let value: String

    var body: some View {
        HStack {
            Text(label)
                .font(.system(size: 11, weight: .semibold, design: .monospaced))
                .foregroundStyle(.secondary)
            Spacer()
            Text(value)
                .font(.system(size: 11, weight: .medium, design: .monospaced))
                .textSelection(.enabled)
        }
    }
}

private struct IDEEmptyState: View {
    let title: String
    let message: String

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title)
                .font(.headline)
            Text(message)
                .font(.system(size: 12))
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(
            RoundedRectangle(cornerRadius: 10)
                .fill(Color(nsColor: .textBackgroundColor))
        )
    }
}

private struct SkillChip: View {
    let title: String
    let subtitle: String
    let isSelected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(.primary)
                Text(subtitle)
                    .font(.system(size: 10, weight: .medium, design: .monospaced))
                    .foregroundStyle(.secondary)
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 8)
            .background(
                RoundedRectangle(cornerRadius: 8)
                    .fill(isSelected ? Color.accentColor.opacity(0.14) : Color(nsColor: .textBackgroundColor))
            )
            .overlay(
                RoundedRectangle(cornerRadius: 8)
                    .stroke(isSelected ? Color.accentColor : Color.black.opacity(0.08), lineWidth: 1)
            )
        }
        .buttonStyle(.plain)
    }
}

private struct PromptListButton: View {
    let title: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack {
                Image(systemName: "chevron.right")
                    .font(.system(size: 10, weight: .bold))
                Text(title)
                    .font(.system(size: 12))
                Spacer()
            }
            .padding(.horizontal, 8)
            .padding(.vertical, 7)
            .background(
                RoundedRectangle(cornerRadius: 8)
                    .fill(Color(nsColor: .textBackgroundColor))
            )
        }
        .buttonStyle(.plain)
    }
}

private struct PathBadge: View {
    let path: String

    var body: some View {
        Text(path)
            .font(.system(size: 11, weight: .medium, design: .monospaced))
            .foregroundStyle(.secondary)
            .lineLimit(1)
    }
}

private struct WorkspaceNodeRow: View {
    let node: WorkspaceNode
    let isSelected: Bool
    let onSelect: () -> Void

    var body: some View {
        Button(action: onSelect) {
            HStack(spacing: 8) {
                Image(systemName: node.isDirectory ? "folder" : "doc.text")
                    .foregroundStyle(node.isDirectory ? Color.accentColor : Color.secondary)
                Text(node.name)
                    .font(.system(size: 12))
                    .foregroundStyle(.primary)
                Spacer()
            }
            .padding(.horizontal, 8)
            .padding(.vertical, 5)
            .background(
                RoundedRectangle(cornerRadius: 6)
                    .fill(isSelected ? Color.accentColor.opacity(0.12) : Color.clear)
            )
        }
        .buttonStyle(.plain)
    }
}

private struct WorkflowStepCard: View {
    @Binding var step: WorkflowStep
    let roleChoices: [RoleDocument]
    let onDuplicate: () -> Void
    let onMoveUp: () -> Void
    let onMoveDown: () -> Void
    let onDelete: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text(step.id)
                    .font(.system(size: 12, weight: .semibold, design: .monospaced))
                    .padding(.horizontal, 8)
                    .padding(.vertical, 5)
                    .background(
                        RoundedRectangle(cornerRadius: 6)
                            .fill(Color.accentColor.opacity(0.14))
                    )

                Spacer()

                HStack(spacing: 8) {
                    CompactActionButton(title: "Up", action: onMoveUp)
                    CompactActionButton(title: "Down", action: onMoveDown)
                    CompactActionButton(title: "Copy", action: onDuplicate)
                    CompactActionButton(title: "Delete", action: onDelete)
                }
            }

            HStack(alignment: .top, spacing: 16) {
                VStack(alignment: .leading, spacing: 8) {
                    IDELabel("Step id")
                    TextField("inspect", text: $step.id)
                        .textFieldStyle(.roundedBorder)
                }

                VStack(alignment: .leading, spacing: 8) {
                    IDELabel("Role")
                    Picker("Role", selection: $step.role) {
                        Text("No role yet").tag("")
                        if !step.role.isEmpty && !roleChoices.contains(where: { $0.path == step.role }) {
                            Text(step.role).tag(step.role)
                        }
                        ForEach(roleChoices) { role in
                            Text(role.path).tag(role.path)
                        }
                    }
                    .pickerStyle(.menu)
                }
            }

            IDELabel("Prompt")
            CodeEditor(text: $step.prompt, minHeight: 180)
        }
        .padding(12)
        .background(
            RoundedRectangle(cornerRadius: 10)
                .fill(Color(nsColor: .textBackgroundColor))
        )
    }
}

private struct CompactActionButton: View {
    let title: String
    let action: () -> Void

    var body: some View {
        Button(title, action: action)
            .buttonStyle(.bordered)
            .controlSize(.small)
    }
}

private struct CodeEditor: View {
    @Binding var text: String
    let minHeight: CGFloat

    var body: some View {
        TextEditor(text: $text)
            .font(.system(size: 13, weight: .regular, design: .monospaced))
            .padding(8)
            .frame(maxWidth: .infinity, minHeight: minHeight, alignment: .topLeading)
            .background(
                RoundedRectangle(cornerRadius: 10)
                    .fill(Color(nsColor: .textBackgroundColor))
            )
            .overlay(
                RoundedRectangle(cornerRadius: 10)
                    .stroke(Color.black.opacity(0.08), lineWidth: 1)
            )
    }
}

private struct CodeBlock: View {
    let text: String

    var body: some View {
        ScrollView {
            Text(text.isEmpty ? " " : text)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(12)
                .font(.system(size: 12, weight: .regular, design: .monospaced))
                .foregroundStyle(.primary)
                .textSelection(.enabled)
        }
        .background(
            RoundedRectangle(cornerRadius: 10)
                .fill(Color(nsColor: .textBackgroundColor))
        )
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(Color.black.opacity(0.08), lineWidth: 1)
        )
    }
}

private struct FlowLayout: Layout {
    let spacing: CGFloat
}

extension FlowLayout {
    func sizeThatFits(
        proposal: ProposedViewSize,
        subviews: Subviews,
        cache: inout ()
    ) -> CGSize {
        let width = proposal.width ?? 320
        var x: CGFloat = 0
        var y: CGFloat = 0
        var rowHeight: CGFloat = 0

        for subview in subviews {
            let size = subview.sizeThatFits(.unspecified)
            if x + size.width > width, x > 0 {
                x = 0
                y += rowHeight + spacing
                rowHeight = 0
            }

            rowHeight = max(rowHeight, size.height)
            x += size.width + spacing
        }

        return CGSize(width: width, height: y + rowHeight)
    }

    func placeSubviews(
        in bounds: CGRect,
        proposal: ProposedViewSize,
        subviews: Subviews,
        cache: inout ()
    ) {
        var x = bounds.minX
        var y = bounds.minY
        var rowHeight: CGFloat = 0

        for subview in subviews {
            let size = subview.sizeThatFits(.unspecified)
            if x + size.width > bounds.maxX, x > bounds.minX {
                x = bounds.minX
                y += rowHeight + spacing
                rowHeight = 0
            }

            subview.place(
                at: CGPoint(x: x, y: y),
                proposal: ProposedViewSize(width: size.width, height: size.height)
            )

            x += size.width + spacing
            rowHeight = max(rowHeight, size.height)
        }
    }
}
