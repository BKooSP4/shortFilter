//
//  SafariWebExtensionHandler.swift
//  shortFilter Extension
//
//  Answers {type: "license"} from the extension's JavaScript with the purchase / trial state
//  that the app keeps in the shared App Group.
//

import SafariServices
import StoreKit
import os.log

private enum License {
    static let productID = "KUMA.shortFilter.unlock"
    static let appGroup = "group.KUMA.shortFilter"
    static let trialDays = 7
    static let unlockedKey = "unlocked"
    static let trialStartKey = "trialStart"
}

class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {

    func beginRequest(with context: NSExtensionContext) {
        let request = context.inputItems.first as? NSExtensionItem
        let message: Any?
        if #available(iOS 15.0, macOS 11.0, *) {
            message = request?.userInfo?[SFExtensionMessageKey]
        } else {
            message = request?.userInfo?["message"]
        }
        let type = (message as? [String: Any])?["type"] as? String

        guard type == "license" else {
            reply(context, ["error": "unknown message"])
            return
        }
        Task {
            let status = await licenseStatus()
            reply(context, status)
        }
    }

    private func licenseStatus() async -> [String: Any] {
        let d = UserDefaults(suiteName: License.appGroup) ?? .standard
        var start = d.double(forKey: License.trialStartKey)
        if start == 0 {                       // extension used before the app was ever opened
            start = Date().timeIntervalSince1970
            d.set(start, forKey: License.trialStartKey)
        }
        var unlocked = d.bool(forKey: License.unlockedKey)
        if !unlocked {
            // Bought on another device, or the app hasn't been opened since: ask StoreKit directly.
            for await result in Transaction.currentEntitlements {
                if case .verified(let t) = result, t.productID == License.productID, t.revocationDate == nil {
                    unlocked = true
                    d.set(true, forKey: License.unlockedKey)
                }
            }
        }
        return [
            "unlocked": unlocked,
            "trialStart": start * 1000,       // ms, like JavaScript's Date.now()
            "trialDays": License.trialDays,
        ]
    }

    private func reply(_ context: NSExtensionContext, _ payload: [String: Any]) {
        let response = NSExtensionItem()
        if #available(iOS 15.0, macOS 11.0, *) {
            response.userInfo = [SFExtensionMessageKey: payload]
        } else {
            response.userInfo = ["message": payload]
        }
        context.completeRequest(returningItems: [response], completionHandler: nil)
        os_log(.default, "shortFilter license reply: %@", String(describing: payload))
    }
}
