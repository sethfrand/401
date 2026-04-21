// swift-tools-version: 6.3
import PackageDescription

let package = Package(
    name: "WorkflowStudio",
    platforms: [
        .macOS(.v14)
    ],
    products: [
        .library(
            name: "WorkflowStudioCore",
            targets: ["WorkflowStudioCore"]
        ),
        .executable(
            name: "WorkflowStudio",
            targets: ["WorkflowStudio"]
        )
    ],
    targets: [
        .target(
            name: "WorkflowStudioCore",
            path: "Sources/WorkflowStudioCore"
        ),
        .executableTarget(
            name: "WorkflowStudio",
            dependencies: ["WorkflowStudioCore"],
            path: "Sources/WorkflowStudio"
        ),
        .testTarget(
            name: "WorkflowStudioCoreTests",
            dependencies: ["WorkflowStudioCore"],
            path: "Tests/WorkflowStudioCoreTests"
        )
    ]
)
