import Foundation

public enum WorkflowYAML {
    public static func encode(_ workflow: WorkflowDocument) -> String {
        var lines: [String] = []
        lines.append("version: \(workflow.version)")
        lines.append("defaults:")
        lines.append("  sandbox: \(workflow.defaults.sandbox)")

        if workflow.defaults.skills.isEmpty {
            lines.append("  skills: []")
        } else {
            lines.append("  skills:")
            for skill in workflow.defaults.skills {
                lines.append("    - \(skill)")
            }
        }

        lines.append("steps:")
        for step in workflow.steps {
            lines.append("  - id: \(step.id)")
            if !step.role.isEmpty {
                lines.append("    role: \(step.role)")
            }
            lines.append("    prompt: |")

            let promptLines = step.prompt.isEmpty ? [""] : step.prompt.components(separatedBy: .newlines)
            for promptLine in promptLines {
                lines.append("      \(promptLine)")
            }
        }

        return lines.joined(separator: "\n") + "\n"
    }

    public static func decode(fileName: String, title: String? = nil, text: String) -> WorkflowDocument {
        let lines = text.components(separatedBy: .newlines)
        var version = 1
        var defaults = WorkflowDefaults()
        var steps: [WorkflowStep] = []
        var index = 0

        func trimmedValue(after prefix: String, in line: String) -> String {
            String(line.trimmingCharacters(in: .whitespaces).dropFirst(prefix.count))
                .trimmingCharacters(in: .whitespaces)
        }

        while index < lines.count {
            let line = lines[index]
            let trimmed = line.trimmingCharacters(in: .whitespaces)

            if trimmed.hasPrefix("version:") {
                version = Int(trimmedValue(after: "version:", in: line)) ?? 1
                index += 1
                continue
            }

            if trimmed == "defaults:" {
                index += 1
                while index < lines.count, lines[index].hasPrefix("  ") {
                    let defaultsLine = lines[index]
                    let defaultsTrimmed = defaultsLine.trimmingCharacters(in: .whitespaces)

                    if defaultsTrimmed.hasPrefix("sandbox:") {
                        defaults.sandbox = trimmedValue(after: "sandbox:", in: defaultsLine)
                        index += 1
                        continue
                    }

                    if defaultsTrimmed == "skills: []" {
                        defaults.skills = []
                        index += 1
                        continue
                    }

                    if defaultsTrimmed == "skills:" {
                        index += 1
                        var skills: [String] = []
                        while index < lines.count {
                            let skillLine = lines[index]
                            if !skillLine.hasPrefix("    - ") {
                                break
                            }

                            skills.append(
                                String(skillLine.trimmingCharacters(in: .whitespaces).dropFirst(2))
                                    .trimmingCharacters(in: .whitespaces)
                            )
                            index += 1
                        }
                        defaults.skills = skills
                        continue
                    }

                    index += 1
                }
                continue
            }

            if trimmed == "steps:" {
                index += 1
                while index < lines.count {
                    let line = lines[index]
                    if !line.hasPrefix("  - id: ") {
                        index += 1
                        continue
                    }

                    var step = WorkflowStep(id: String(line.dropFirst("  - id: ".count)).trimmingCharacters(in: .whitespaces))
                    index += 1

                    while index < lines.count {
                        let stepLine = lines[index]
                        if stepLine.hasPrefix("  - id: ") {
                            break
                        }

                        let stepTrimmed = stepLine.trimmingCharacters(in: .whitespaces)
                        if stepTrimmed.hasPrefix("role:") {
                            step.role = trimmedValue(after: "role:", in: stepLine)
                            index += 1
                            continue
                        }

                        if stepTrimmed == "prompt: |" {
                            index += 1
                            var promptLines: [String] = []
                            while index < lines.count {
                                let promptLine = lines[index]
                                if promptLine.hasPrefix("  - id: ") {
                                    break
                                }
                                if promptLine.hasPrefix("      ") {
                                    promptLines.append(String(promptLine.dropFirst(6)))
                                    index += 1
                                    continue
                                }
                                if promptLine.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                                    promptLines.append("")
                                    index += 1
                                    continue
                                }
                                break
                            }
                            step.prompt = promptLines.joined(separator: "\n")
                            continue
                        }

                        index += 1
                    }

                    steps.append(step)
                }
            } else {
                index += 1
            }
        }

        return WorkflowDocument(
            fileName: fileName,
            title: title ?? fileName.replacingOccurrences(of: ".yaml", with: "").replacingOccurrences(of: "-", with: " ").capitalized,
            version: version,
            defaults: defaults,
            steps: steps
        )
    }
}

public enum FrontMatterParser {
    public static func parse(_ text: String) -> (FrontMatter, String) {
        let lines = text.components(separatedBy: .newlines)
        guard lines.first?.trimmingCharacters(in: .whitespaces) == "---" else {
            return (FrontMatter(), text)
        }

        var closingIndex: Int?
        for index in 1..<lines.count where lines[index].trimmingCharacters(in: .whitespaces) == "---" {
            closingIndex = index
            break
        }

        guard let closingIndex else {
            return (FrontMatter(), text)
        }

        var frontMatter = FrontMatter()
        for line in lines[1..<closingIndex] {
            let trimmed = line.trimmingCharacters(in: .whitespaces)
            if trimmed.hasPrefix("name:") {
                frontMatter.name = value(after: "name:", in: trimmed)
            } else if trimmed.hasPrefix("description:") {
                frontMatter.description = value(after: "description:", in: trimmed)
            }
        }

        let body = lines[(closingIndex + 1)...].joined(separator: "\n").trimmingCharacters(in: .newlines)
        return (frontMatter, body)
    }

    private static func value(after prefix: String, in line: String) -> String {
        let raw = String(line.dropFirst(prefix.count)).trimmingCharacters(in: .whitespaces)
        return raw.trimmingCharacters(in: CharacterSet(charactersIn: "\""))
    }
}
