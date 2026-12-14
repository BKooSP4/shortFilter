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

    override func viewDidLoad() {
        super.viewDidLoad()

        self.webView.navigationDelegate = self
        self.webView.scrollView.isScrollEnabled = true
        self.webView.scrollView.contentInsetAdjustmentBehavior = .never   // the page handles safe areas itself
        self.webView.isOpaque = false
        self.webView.backgroundColor = .systemGroupedBackground
        self.webView.scrollView.backgroundColor = .systemGroupedBackground

        self.webView.configuration.userContentController.add(self, name: "controller")

        self.webView.loadFileURL(Bundle.main.url(forResource: "Main", withExtension: "html")!, allowingReadAccessTo: Bundle.main.resourceURL!)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        // Override point for customization.
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let action = message.body as? String else { return }
        if action == "open-youtube", let url = URL(string: "https://m.youtube.com/") {
            UIApplication.shared.open(url)   // opens in Safari, where the extension runs
        }
    }

}
