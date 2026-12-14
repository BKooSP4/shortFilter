//
//  ViewController.swift
//  shortFilter
//
//  Created by DrKoo on 12/13/26.
//

import UIKit
import WebKit

class ViewController: UIViewController, WKNavigationDelegate, WKScriptMessageHandler {

    @IBOutlet var webView: WKWebView!
    private let store = Store.shared
    private var pageReady = false

    override func viewDidLoad() {
        super.viewDidLoad()

        self.webView.navigationDelegate = self
        self.webView.scrollView.isScrollEnabled = true
        self.webView.scrollView.contentInsetAdjustmentBehavior = .never   // the page handles safe areas itself
        self.webView.isOpaque = false
        self.webView.backgroundColor = .systemGroupedBackground
        self.webView.scrollView.backgroundColor = .systemGroupedBackground

        self.webView.configuration.userContentController.add(self, name: "controller")

        store.onChange = { [weak self] in self?.pushState() }
        store.onNotice = { [weak self] text in self?.callPage("notice", text) }

        self.webView.loadFileURL(Bundle.main.url(forResource: "Main", withExtension: "html")!, allowingReadAccessTo: Bundle.main.resourceURL!)

        NotificationCenter.default.addObserver(self, selector: #selector(becameActive),
                                               name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    @objc private func becameActive() {
        Task { await store.refresh() }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        pageReady = true
        pushState()
        Task { await store.refresh() }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let action = message.body as? String else { return }
        switch action {
        case "open-youtube":
            if let url = URL(string: "https://m.youtube.com/") {
                UIApplication.shared.open(url)   // opens in Safari, where the extension runs
            }
        case "buy":
            Task { await store.buy() }
        case "restore":
            Task { await store.restore() }
        default:
            break
        }
    }

    private func pushState() {
        callPage("setLicense", store.snapshot)
    }

    /// Calls window.sfApp[name](arg) in the page.
    private func callPage(_ name: String, _ arg: Any) {
        guard pageReady,
              let data = try? JSONSerialization.data(withJSONObject: [arg], options: [.fragmentsAllowed]),
              let json = String(data: data, encoding: .utf8) else { return }
        webView.evaluateJavaScript("window.sfApp && window.sfApp.\(name).apply(null, \(json))", completionHandler: nil)
    }
}
