import SwiftUI
import WebKit

struct WebPreview: NSViewRepresentable {
    let target: PreviewTarget
    let reloadToken: Int

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeNSView(context: Context) -> WKWebView {
        let webView = WKWebView(frame: .zero)
        webView.allowsMagnification = true
        return webView
    }

    func updateNSView(_ webView: WKWebView, context: Context) {
        guard context.coordinator.lastTarget != target || context.coordinator.lastReloadToken != reloadToken else {
            return
        }

        context.coordinator.lastTarget = target
        context.coordinator.lastReloadToken = reloadToken
        if target.url.isFileURL {
            webView.loadFileURL(target.url, allowingReadAccessTo: target.readAccessURL)
        } else {
            webView.load(URLRequest(url: target.url))
        }
    }

    final class Coordinator {
        var lastTarget: PreviewTarget?
        var lastReloadToken = -1
    }
}
