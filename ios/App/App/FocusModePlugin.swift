import Foundation
import UIKit
import Capacitor

/**
 * Native iOS/iPadOS Focus & Yeolpumta-style Power-Saving Plugin for 나의 GOD生.
 *
 * Capabilities:
 * - Keeps screen awake (isIdleTimerDisabled) while studying or in blackout power-save mode.
 * - Dims hardware screen brightness cleanly in blackout mode and always restores user brightness on exit/background.
 * - Enables iPhone proximity sensor (face-down screen off) while in blackout mode.
 * - Distinguishes genuine device lock while in power-save mode (protectedDataWillBecomeUnavailable)
 *   from switching to other apps (willResignActive / didEnterBackground while unlocked),
 *   so leaving to KakaoTalk/YouTube/Split View strictly blocks study time while locked power-save keeps counting.
 */
@objc(FocusModePlugin)
public class FocusModePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FocusModePlugin"
    public let jsName = "FocusMode"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "enablePowerSave", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "disablePowerSave", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setKeepScreenAwake", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getStatus", returnType: CAPPluginReturnPromise)
    ]

    private var observers: [NSObjectProtocol] = []
    private var isPowerSaveActive = false
    private var keepAwakeForTimer = false
    private var savedBrightness: CGFloat? = nil
    private var lockedWhilePowerSave = false
    private var unlockWindowWorkItem: DispatchWorkItem? = nil

    override public func load() {
        let nc = NotificationCenter.default

        observers.append(nc.addObserver(
            forName: UIApplication.willResignActiveNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            guard let self = self else { return }
            self.restoreBrightnessIfNeeded()
            self.notifyListeners("focusStateChange", data: [
                "state": "away",
                "reason": "resign_active",
                "isPowerSave": self.isPowerSaveActive,
                "isScreenLocked": false
            ])
        })

        observers.append(nc.addObserver(
            forName: UIApplication.didEnterBackgroundNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            guard let self = self else { return }
            self.restoreBrightnessIfNeeded()
            self.notifyListeners("focusStateChange", data: [
                "state": "away",
                "reason": "background",
                "isPowerSave": self.isPowerSaveActive,
                "isScreenLocked": false
            ])
        })

        observers.append(nc.addObserver(
            forName: UIApplication.protectedDataWillBecomeUnavailableNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            guard let self = self else { return }
            self.unlockWindowWorkItem?.cancel()
            self.unlockWindowWorkItem = nil
            if self.isPowerSaveActive {
                self.lockedWhilePowerSave = true
                self.notifyListeners("focusStateChange", data: [
                    "state": "locked_power_save",
                    "reason": "device_locked",
                    "isPowerSave": true,
                    "isScreenLocked": true
                ])
            }
        })

        observers.append(nc.addObserver(
            forName: UIApplication.protectedDataDidBecomeAvailableNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            guard let self = self else { return }
            guard self.lockedWhilePowerSave else { return }
            // If user unlocked the device and opened another app instead of returning straight to 나의 GOD生,
            // cancel lockedWhilePowerSave after a 2-second grace window so time in other apps is strictly blocked.
            self.unlockWindowWorkItem?.cancel()
            let work = DispatchWorkItem { [weak self] in
                guard let self = self else { return }
                if UIApplication.shared.applicationState != .active {
                    self.lockedWhilePowerSave = false
                }
            }
            self.unlockWindowWorkItem = work
            DispatchQueue.main.asyncAfter(deadline: .now() + 2.0, execute: work)
        })

        observers.append(nc.addObserver(
            forName: UIApplication.didBecomeActiveNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            guard let self = self else { return }
            self.unlockWindowWorkItem?.cancel()
            self.unlockWindowWorkItem = nil

            let returnedFromLock = self.lockedWhilePowerSave && self.isPowerSaveActive
            self.lockedWhilePowerSave = false

            if self.isPowerSaveActive {
                self.applyPowerSaveHardwareState(dimBrightness: true, enableProximity: true)
            } else {
                UIApplication.shared.isIdleTimerDisabled = self.keepAwakeForTimer
            }

            self.notifyListeners("focusStateChange", data: [
                "state": "active",
                "reason": returnedFromLock ? "unlocked_power_save" : "foreground",
                "isPowerSave": self.isPowerSaveActive,
                "returnedFromPowerSaveLock": returnedFromLock
            ])
        })

        observers.append(nc.addObserver(
            forName: UIApplication.willTerminateNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            self?.restoreBrightnessIfNeeded()
            UIApplication.shared.isIdleTimerDisabled = false
            UIDevice.current.isProximityMonitoringEnabled = false
        })
    }

    deinit {
        unlockWindowWorkItem?.cancel()
        for observer in observers {
            NotificationCenter.default.removeObserver(observer)
        }
        DispatchQueue.main.async {
            if let orig = self.savedBrightness {
                UIScreen.main.brightness = orig
                self.savedBrightness = nil
            }
            UIApplication.shared.isIdleTimerDisabled = false
            UIDevice.current.isProximityMonitoringEnabled = false
        }
    }

    private func applyPowerSaveHardwareState(dimBrightness: Bool, enableProximity: Bool) {
        UIApplication.shared.isIdleTimerDisabled = true
        if dimBrightness {
            if savedBrightness == nil {
                savedBrightness = UIScreen.main.brightness
            }
            UIScreen.main.brightness = 0.02
        }
        if enableProximity && UIDevice.current.userInterfaceIdiom == .phone {
            UIDevice.current.isProximityMonitoringEnabled = true
        }
    }

    private func restoreBrightnessIfNeeded() {
        if let orig = savedBrightness {
            UIScreen.main.brightness = orig
            savedBrightness = nil
        }
    }

    @objc func enablePowerSave(_ call: CAPPluginCall) {
        let dimBrightness = call.getBool("dimBrightness") ?? true
        let enableProximity = call.getBool("enableProximity") ?? true

        DispatchQueue.main.async {
            self.isPowerSaveActive = true
            self.lockedWhilePowerSave = false
            self.applyPowerSaveHardwareState(dimBrightness: dimBrightness, enableProximity: enableProximity)
            call.resolve([
                "ok": true,
                "isPowerSave": true
            ])
        }
    }

    @objc func disablePowerSave(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.isPowerSaveActive = false
            self.lockedWhilePowerSave = false
            self.unlockWindowWorkItem?.cancel()
            self.unlockWindowWorkItem = nil
            self.restoreBrightnessIfNeeded()
            UIDevice.current.isProximityMonitoringEnabled = false
            UIApplication.shared.isIdleTimerDisabled = self.keepAwakeForTimer
            call.resolve([
                "ok": true,
                "isPowerSave": false
            ])
        }
    }

    @objc func setKeepScreenAwake(_ call: CAPPluginCall) {
        let enabled = call.getBool("enabled") ?? false
        DispatchQueue.main.async {
            self.keepAwakeForTimer = enabled
            UIApplication.shared.isIdleTimerDisabled = self.isPowerSaveActive || self.keepAwakeForTimer
            call.resolve([
                "ok": true,
                "keepAwake": UIApplication.shared.isIdleTimerDisabled
            ])
        }
    }

    @objc func getStatus(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            call.resolve([
                "isPowerSave": self.isPowerSaveActive,
                "keepAwake": UIApplication.shared.isIdleTimerDisabled,
                "platform": "ios"
            ])
        }
    }
}
