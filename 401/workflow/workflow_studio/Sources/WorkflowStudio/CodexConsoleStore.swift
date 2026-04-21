import Foundation
import WorkflowStudioCore

@MainActor
final class CodexConsoleStore: ObservableObject {
    @Published var prompt = ""
    @Published var consoleOutput = ""
    @Published var statusMessage = "Ready to run Codex."
    @Published var lastCommand = "codex exec --skip-git-repo-check -"
    @Published var isRunning = false

    private var process: Process?

    func suggestPrompt(for workflow: WorkflowDocument) {
        guard prompt.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            return
        }

        prompt = """
        Use the workflow in `agent_workflows/workflows/\(workflow.fileName)` and the current workspace team to move the project forward.

        Focus on the next meaningful implementation step and explain what you changed.
        """
    }

    func runCodexPrompt(in workspaceURL: URL) {
        let command = "codex exec --skip-git-repo-check -"
        startProcess(
            command: command,
            in: workspaceURL,
            stdin: prompt
        )
    }

    func runWorkflow(_ workflow: WorkflowDocument, in workspaceURL: URL) {
        let command = "python3 agent_workflows/scripts/run_workflow.py \(shellQuote("agent_workflows/workflows/\(workflow.fileName)"))"
        startProcess(
            command: command,
            in: workspaceURL,
            stdin: nil
        )
    }

    func stop() {
        process?.terminate()
        process = nil
        isRunning = false
        statusMessage = "Stopped."
    }

    private func startProcess(command: String, in workspaceURL: URL, stdin: String?) {
        guard !isRunning else {
            statusMessage = "A command is already running."
            return
        }

        consoleOutput = ""
        statusMessage = "Running..."
        lastCommand = command
        isRunning = true

        let process = Process()
        let stdoutPipe = Pipe()
        let stderrPipe = Pipe()
        let stdinPipe = Pipe()

        process.executableURL = URL(fileURLWithPath: "/bin/zsh")
        process.arguments = ["-lc", command]
        process.currentDirectoryURL = workspaceURL
        process.standardOutput = stdoutPipe
        process.standardError = stderrPipe
        process.standardInput = stdin == nil ? nil : stdinPipe

        stdoutPipe.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let data = handle.availableData
            guard !data.isEmpty, let text = String(data: data, encoding: .utf8) else {
                return
            }

            Task { @MainActor in
                self?.consoleOutput.append(text)
            }
        }

        stderrPipe.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let data = handle.availableData
            guard !data.isEmpty, let text = String(data: data, encoding: .utf8) else {
                return
            }

            Task { @MainActor in
                self?.consoleOutput.append(text)
            }
        }

        process.terminationHandler = { [weak self] finishedProcess in
            stdoutPipe.fileHandleForReading.readabilityHandler = nil
            stderrPipe.fileHandleForReading.readabilityHandler = nil

            Task { @MainActor in
                self?.isRunning = false
                self?.process = nil
                self?.statusMessage = finishedProcess.terminationStatus == 0
                    ? "Finished successfully."
                    : "Exited with code \(finishedProcess.terminationStatus)."
            }
        }

        do {
            try process.run()
            self.process = process

            if let stdin {
                if let data = stdin.data(using: .utf8) {
                    stdinPipe.fileHandleForWriting.write(data)
                }
                stdinPipe.fileHandleForWriting.closeFile()
            }
        } catch {
            self.process = nil
            isRunning = false
            statusMessage = "Failed to start command: \(error.localizedDescription)"
        }
    }

    private func shellQuote(_ value: String) -> String {
        "'" + value.replacingOccurrences(of: "'", with: "'\\''") + "'"
    }
}
