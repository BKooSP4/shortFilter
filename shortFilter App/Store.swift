//
//  Store.swift
//  shortFilter
//
//  One-time purchase ("Unlock TubeSieve"), restore, and the 7-day free trial.
//  The result is written to the App Group so the Safari extension can read it.
//

import Foundation
import StoreKit
import Security

enum License {
    static let productID = "KUMA.shortFilter.unlock"
    static let appGroup = "group.KUMA.shortFilter"
    static let trialDays = 7
    static let unlockedKey = "unlocked"
    static let trialStartKey = "trialStart"      // seconds since 1970
    static let installIDKey = "installID"            // new on every install; deleted with the app
    static let installUpgradedKey = "installUpgraded" // the ID was first made by an update, not a new install

    static var shared: UserDefaults { UserDefaults(suiteName: appGroup) ?? .standard }

    /// Makes the install ID if there isn't one. Must run before anything writes `trialStartKey`:
    /// a trial start without an ID means an older version was already installed (an update).
    /// The same code is in the extension (SafariWebExtensionHandler.swift); whichever runs first makes the ID.
    static func ensureInstallID(_ d: UserDefaults) {
        guard d.string(forKey: installIDKey) == nil else { return }
        d.set(d.double(forKey: trialStartKey) > 0, forKey: installUpgradedKey)
        d.set(UUID().uuidString, forKey: installIDKey)
    }
}

@MainActor
final class Store {
    static let shared = Store()

    private(set) var product: Product?
    private(set) var unlocked = false
    private(set) var busy = false
    /// Called whenever something the screen shows has changed.
    var onChange: (() -> Void)?
    /// A one-off message for the screen, e.g. "Purchase restored."
    var onNotice: ((String) -> Void)?

    private var updates: Task<Void, Never>?

    private init() {
        License.ensureInstallID(License.shared)
        unlocked = License.shared.bool(forKey: License.unlockedKey)
        updates = Task { [weak self] in
            for await result in Transaction.updates {
                if case .verified(let t) = result { await t.finish() }
                await self?.refresh()
            }
        }
    }

    // MARK: Trial

    var trialStart: Date {
        let t = License.shared.double(forKey: License.trialStartKey)
        return t > 0 ? Date(timeIntervalSince1970: t) : Date()
    }
    var trialDaysLeft: Int {
        let end = trialStart.addingTimeInterval(TimeInterval(License.trialDays * 86_400))
        return max(0, Int(ceil(end.timeIntervalSinceNow / 86_400)))
    }

    /// The trial starts the first time the app or extension runs. The start date is also kept in the
    /// Keychain, which survives deleting the app, so reinstalling doesn't restart the trial.
    private func settleTrialStart() async {
        let d = License.shared
        var start = d.double(forKey: License.trialStartKey)
        if let saved = TrialKeychain.read(), saved > 0 { start = start == 0 ? saved : min(start, saved) }
        if start == 0 { start = Date().timeIntervalSince1970 }
        d.set(start, forKey: License.trialStartKey)
        TrialKeychain.write(start)
    }

    // MARK: Products & entitlements

    func refresh() async {
        await settleTrialStart()
        if product == nil {
            product = try? await Product.products(for: [License.productID]).first
        }
        var owned = false
        for await result in Transaction.currentEntitlements {
            if case .verified(let t) = result, t.productID == License.productID, t.revocationDate == nil {
                owned = true
            }
        }
        setUnlocked(owned)
    }

    private func setUnlocked(_ value: Bool) {
        unlocked = value
        License.shared.set(value, forKey: License.unlockedKey)
        onChange?()
    }

    // MARK: Actions

    func buy() async {
        guard !busy else { return }
        if product == nil { await refresh() }
        guard let product else {
            onNotice?("Couldn't load the purchase information. Please try again later.")
            return
        }
        busy = true; onChange?()
        defer { busy = false; onChange?() }
        do {
            switch try await product.purchase() {
            case .success(.verified(let t)):
                await t.finish()
                setUnlocked(true)
                onNotice?("Thank you! TubeSieve is unlocked.")
            case .success(.unverified):
                onNotice?("The purchase couldn't be verified. Please try Restore Purchases.")
            case .pending:
                onNotice?("Your purchase is waiting for approval. TubeSieve unlocks as soon as it's approved.")
            case .userCancelled:
                break
            @unknown default:
                break
            }
        } catch {
            onNotice?("The purchase didn't go through: \(error.localizedDescription)")
        }
    }

    func restore() async {
        guard !busy else { return }
        busy = true; onChange?()
        defer { busy = false; onChange?() }
        do { try await AppStore.sync() } catch {
            // AppStore.sync throws if the person cancels the sign-in; still check what we have.
        }
        await refresh()
        onNotice?(unlocked ? "Your purchase has been restored." : "No previous purchase was found for this Apple ID.")
    }

    /// What the web page shows.
    var snapshot: [String: Any] {
        [
            "unlocked": unlocked,
            "busy": busy,
            "trialDays": License.trialDays,
            "daysLeft": trialDaysLeft,
            "price": product?.displayPrice ?? "",
        ]
    }
}

/// The trial start date in the Keychain (this app only).
enum TrialKeychain {
    private static let query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "KUMA.shortFilter.trial",
        kSecAttrAccount as String: "trialStart",
    ]
    static func read() -> Double? {
        var q = query
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess,
              let data = out as? Data, let text = String(data: data, encoding: .utf8) else { return nil }
        return Double(text)
    }
    static func write(_ value: Double) {
        let data = Data(String(value).utf8)
        let status = SecItemUpdate(query as CFDictionary, [kSecValueData as String: data] as CFDictionary)
        if status == errSecItemNotFound {
            var q = query
            q[kSecValueData as String] = data
            q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
            SecItemAdd(q as CFDictionary, nil)
        }
    }
}
