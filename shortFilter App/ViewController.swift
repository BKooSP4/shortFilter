//
//  ViewController.swift
//  shortFilter
//
//  Created by DrKoo on 12/13/26.
//

import UIKit
import WebKit
import MessageUI
import StoreKit

/// Home Screen quick actions and the matching buttons on the app's page.
enum QuickAction: String {
    case setup, help, feedback, review, share
}

enum AppInfo {
    static let feedbackEmail = "kumatech@icloud.com"
    /// The numeric Apple ID from App Store Connect (App Information › Apple ID). Until it is set,
    /// "Leave a Review" uses the system rating prompt and "Share" shares text without a link.
    static let appStoreID = ""
    static var appStoreURL: URL? {
        appStoreID.isEmpty ? nil : URL(string: "https://apps.apple.com/app/id\(appStoreID)")
    }
}

class ViewController: UIViewController, WKNavigationDelegate, WKScriptMessageHandler, MFMailComposeViewControllerDelegate {

    @IBOutlet var webView: WKWebView!
    private let store = Store.shared
    private var pageReady = false
    private var pendingAction: QuickAction?

    override func viewDidLoad() {
        super.viewDidLoad()

        self.webView.navigationDelegate = self
        self.webView.scrollView.isScrollEnabled = true
        self.webView.scrollView.contentInsetAdjustmentBehavior = .never   // the page handles safe areas itself
        self.webView.isOpaque = false
        self.webView.backgroundColor = .systemGroupedBackground
        self.webView.scrollView.backgroundColor = .systemGroupedBackground

        self.webView.configuration.userContentController.add(self, name: "controller")
        // iPad Safari differs (extensions button, desktop YouTube): the guide shows iPad pictures there.
        // Marked before the page renders, so iPhone pictures never flash on iPad.
        if UIDevice.current.userInterfaceIdiom == .pad {
            self.webView.configuration.userContentController.addUserScript(WKUserScript(
                source: "document.documentElement.classList.add('ipad')",
                injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }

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
        if let action = pendingAction {
            pendingAction = nil
            perform(action)
        } else if !UserDefaults.standard.bool(forKey: "seenSetupGuide") {
            callPage("showGuide", true)   // first launch: welcome slides
        }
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
        case "guide-done":
            UserDefaults.standard.set(true, forKey: "seenSetupGuide")
        case let name where QuickAction(rawValue: name) != nil:
            perform(QuickAction(rawValue: name)!)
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

    // MARK: Quick actions

    func perform(_ action: QuickAction) {
        switch action {
        case .setup, .help:
            guard pageReady else { pendingAction = action; return }
            callPage("scrollTo", action.rawValue)
        case .feedback: sendFeedback()
        case .review: askForReview()
        case .share: shareApp()
        }
    }

    private func sendFeedback() {
        let info = Bundle.main.infoDictionary
        let version = (info?["CFBundleShortVersionString"] as? String) ?? "?"
        let build = (info?["CFBundleVersion"] as? String) ?? "?"
        let subject = "TubeSieve: ideas & bugs"
        let body = "\n\n\n---\nTubeSieve \(version) (\(build)) · iOS \(UIDevice.current.systemVersion) · \(Self.deviceModel())"

        if MFMailComposeViewController.canSendMail() {
            let mail = MFMailComposeViewController()
            mail.mailComposeDelegate = self
            mail.setToRecipients([AppInfo.feedbackEmail])
            mail.setSubject(subject)
            mail.setMessageBody(body, isHTML: false)
            present(mail, animated: true)
            return
        }
        var parts = URLComponents()
        parts.scheme = "mailto"
        parts.path = AppInfo.feedbackEmail
        parts.queryItems = [URLQueryItem(name: "subject", value: subject), URLQueryItem(name: "body", value: body)]
        guard let url = parts.url else { showEmailAddress(); return }
        // No Mail account set up: try another mail app via mailto:, else show the address.
        UIApplication.shared.open(url) { [weak self] opened in
            if !opened { self?.showEmailAddress() }
        }
    }

    private func showEmailAddress() {
        let alert = UIAlertController(title: "Ideas & Bugs",
                                      message: "Email us at \(AppInfo.feedbackEmail). We read every message.",
                                      preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Copy Address", style: .default) { _ in
            UIPasteboard.general.string = AppInfo.feedbackEmail
        })
        alert.addAction(UIAlertAction(title: "OK", style: .cancel))
        present(alert, animated: true)
    }

    func mailComposeController(_ controller: MFMailComposeViewController,
                               didFinishWith result: MFMailComposeResult, error: Error?) {
        controller.dismiss(animated: true)
        if result == .sent { callPage("notice", "Thanks! Your message is on its way.") }
    }

    private func askForReview() {
        if let base = AppInfo.appStoreURL,
           let url = URL(string: base.absoluteString + "?action=write-review") {
            UIApplication.shared.open(url)
        } else if let scene = view.window?.windowScene {
            SKStoreReviewController.requestReview(in: scene)
        }
    }

    private func shareApp() {
        var items: [Any] = ["TubeSieve: Block Shorts. Hide YouTube Shorts and filter channels in Safari on iPhone."]
        if let url = AppInfo.appStoreURL { items.append(url) }
        let sheet = UIActivityViewController(activityItems: items, applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = view
        present(sheet, animated: true)
    }

    private static func deviceModel() -> String {
        if let sim = ProcessInfo.processInfo.environment["SIMULATOR_MODEL_IDENTIFIER"] { return sim }
        var info = utsname()
        uname(&info)
        return withUnsafeBytes(of: &info.machine) { raw in
            String(decoding: raw.prefix(while: { $0 != 0 }), as: UTF8.self)
        }
    }
}
