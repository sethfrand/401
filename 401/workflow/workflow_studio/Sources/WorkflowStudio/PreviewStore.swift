import Foundation

struct PreviewTarget: Equatable {
    let url: URL
    let readAccessURL: URL
}

@MainActor
final class PreviewStore: ObservableObject {
    @Published var address = ""
    @Published var statusMessage = "Choose a local file or URL to preview."
    @Published var currentTarget: PreviewTarget?
    @Published private var reloadCount = 0

    var reloadToken: Int { reloadCount }

    func suggestedTargets(from workspaceTree: [WorkspaceNode]) -> [String] {
        let paths = flatten(nodes: workspaceTree)
            .filter { canPreviewPath($0) }

        var suggestions: [String] = []
        suggestions.append("http://localhost:3000")
        suggestions.append(contentsOf: paths.prefix(8))

        var unique: [String] = []
        for suggestion in suggestions where !unique.contains(suggestion) {
            unique.append(suggestion)
        }
        return unique
    }

    func suggestDefaultTarget(from workspaceTree: [WorkspaceNode]) {
        guard address.isEmpty else {
            return
        }

        if let firstPreviewable = flatten(nodes: workspaceTree).first(where: { canPreviewPath($0) }) {
            address = firstPreviewable
        } else {
            address = "http://localhost:3000"
        }
    }

    func loadWorkspacePath(_ path: String, in workspaceURL: URL) {
        address = path
        load(in: workspaceURL)
    }

    func load(in workspaceURL: URL) {
        let trimmed = address.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            statusMessage = "Enter a path or URL first."
            return
        }

        if let remoteURL = URL(string: trimmed), let scheme = remoteURL.scheme, ["http", "https"].contains(scheme) {
            currentTarget = PreviewTarget(url: remoteURL, readAccessURL: workspaceURL)
            statusMessage = "Loaded \(trimmed)"
            reloadCount += 1
            return
        }

        let candidate: URL
        if trimmed.hasPrefix("/") {
            candidate = URL(fileURLWithPath: trimmed)
        } else {
            candidate = workspaceURL.appendingPathComponent(trimmed)
        }

        var isDirectory: ObjCBool = false
        guard FileManager.default.fileExists(atPath: candidate.path, isDirectory: &isDirectory) else {
            statusMessage = "Preview target not found: \(trimmed)"
            return
        }

        var fileURL = candidate
        if isDirectory.boolValue {
            let indexURL = candidate.appendingPathComponent("index.html")
            guard FileManager.default.fileExists(atPath: indexURL.path) else {
                statusMessage = "Folder has no index.html: \(trimmed)"
                return
            }
            fileURL = indexURL
        }

        currentTarget = PreviewTarget(url: fileURL, readAccessURL: workspaceURL)
        statusMessage = "Loaded \(fileURL.lastPathComponent)"
        reloadCount += 1
    }

    func reload() {
        reloadCount += 1
        if currentTarget != nil {
            statusMessage = "Reloaded preview."
        }
    }

    func canPreviewPath(_ path: String) -> Bool {
        let lowered = path.lowercased()
        return lowered.hasSuffix(".html")
            || lowered.hasSuffix(".htm")
            || lowered.hasSuffix(".svg")
    }

    private func flatten(nodes: [WorkspaceNode]) -> [String] {
        var result: [String] = []
        for node in nodes {
            result.append(node.relativePath)
            if let children = node.children {
                result.append(contentsOf: flatten(nodes: children))
            }
        }
        return result
    }
}
