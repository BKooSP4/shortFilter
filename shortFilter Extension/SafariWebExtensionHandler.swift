//
//  SafariWebExtensionHandler.swift
//  shortFilter Extension
//
//  Answers {type: "license"} from the extension's JavaScript with the purchase / trial state
//  that the app keeps in the shared App Group, and {type: "install"} with the install ID, which
//  changes when the app is deleted and installed again (the extension then clears its PIN and data).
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
    static let installIDKey = "installID"            // new on every install; deleted with the app
    static let installUpgradedKey = "installUpgraded" // the ID was first made by an update, not a new install

    /// Makes the install ID if there isn't one. Must run before anything writes `trialStartKey`:
    /// a trial start without an ID means an older version was already installed (an update).
    /// The same code is in the app (Store.swift); whichever runs first makes the ID.
    static func ensureInstallID(_ d: UserDefaults) {
        guard d.string(forKey: installIDKey) == nil else { return }
        d.set(d.double(forKey: trialStartKey) > 0, forKey: installUpgradedKey)
        d.set(UUID().uuidString, forKey: installIDKey)
    }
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

        let d = UserDefaults(suiteName: License.appGroup) ?? .standard
        License.ensureInstallID(d)

        if type == "install" {
            reply(context, [
                "installId": d.string(forKey: License.installIDKey) ?? "",
                "upgraded": d.bool(forKey: License.installUpgradedKey),
            ])
            return
        }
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
        os_log(.default, "shortFilter reply: %@", String(describing: payload))
    }
}
