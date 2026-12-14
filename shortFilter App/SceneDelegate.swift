//
//  SceneDelegate.swift
//  shortFilter
//
//  Created by DrKoo on 12/13/26.
//

import UIKit

class SceneDelegate: UIResponder, UIWindowSceneDelegate {

    var window: UIWindow?
    /// A Home Screen quick action that launched the app, run once the scene is active.
    private var launchShortcut: UIApplicationShortcutItem?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let _ = (scene as? UIWindowScene) else { return }
        launchShortcut = connectionOptions.shortcutItem
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        if let item = launchShortcut {
            launchShortcut = nil
            _ = handle(item)
        }
    }

    /// Quick action chosen while the app was already running (or in the background).
    func windowScene(_ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem,
                     completionHandler: @escaping (Bool) -> Void) {
        completionHandler(handle(shortcutItem))
    }

    private func handle(_ item: UIApplicationShortcutItem) -> Bool {
        // Types are "<bundle id>.<action>", e.g. KUMA.shortFilter.setup
        guard let name = item.type.split(separator: ".").last,
              let action = QuickAction(rawValue: String(name)),
              let controller = window?.rootViewController as? ViewController else { return false }
        controller.perform(action)
        return true
    }
}
