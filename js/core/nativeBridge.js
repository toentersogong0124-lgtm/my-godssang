(function () {
  'use strict';

  window.ExamLog = window.ExamLog || {};

  const API_ORIGIN = 'https://mygodssang.cloud';
  const APP_SCHEME = 'mygodsaeng';
  let initialized = false;

  function getCapacitor() {
    return (typeof window !== 'undefined' && window.Capacitor) ? window.Capacitor : null;
  }

  function isNative() {
    const cap = getCapacitor();
    return Boolean(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
  }

  function getPlatform() {
    const cap = getCapacitor();
    if (cap && typeof cap.getPlatform === 'function') {
      return cap.getPlatform();
    }
    return 'web';
  }

  function getPlugin(name) {
    const cap = getCapacitor();
    if (!cap || !cap.Plugins) return null;
    return cap.Plugins[name] || null;
  }

  /**
   * Resolves API paths cleanly for both web (relative '/api/...') and
   * Capacitor native WebView ('https://mygodssang.cloud/api/...').
   */
  function apiUrl(path) {
    const clean = String(path || '');
    if (!clean) return API_ORIGIN;
    if (/^https?:\/\//i.test(clean)) return clean;
    if (!isNative()) return clean;
    return `${API_ORIGIN}${clean.startsWith('/') ? clean : `/${clean}`}`;
  }

  async function openExternalUrl(url) {
    const target = String(url || '').trim();
    if (!target) return false;
    const Browser = getPlugin('Browser');
    if (isNative() && Browser && typeof Browser.open === 'function') {
      try {
        await Browser.open({ url: target, presentationStyle: 'popover' });
        return true;
      } catch (err) {
        console.warn('[Native.openExternalUrl] Browser plugin failed, falling back:', err);
      }
    }
    window.location.href = target;
    return true;
  }

  async function closeBrowser() {
    const Browser = getPlugin('Browser');
    if (isNative() && Browser && typeof Browser.close === 'function') {
      try {
        await Browser.close();
      } catch {
        // ignore if already closed
      }
    }
  }

  function hapticImpact(style) {
    if (!isNative()) return;
    const Haptics = getPlugin('Haptics');
    if (!Haptics || typeof Haptics.impact !== 'function') return;
    try {
      Haptics.impact({ style: style || 'LIGHT' }).catch(() => {});
    } catch {
      // ignore
    }
  }

  function applyStatusBarTheme(theme) {
    if (!isNative()) return;
    const StatusBar = getPlugin('StatusBar');
    if (!StatusBar) return;
    const isDark = theme === 'dark' || theme === 'midnight';
    const bgHex = theme === 'midnight'
      ? '#090d16'
      : theme === 'dark'
        ? '#111318'
        : '#ffffff';
    try {
      if (typeof StatusBar.setStyle === 'function') {
        StatusBar.setStyle({ style: isDark ? 'DARK' : 'LIGHT' }).catch(() => {});
      }
      if (getPlatform() === 'android' && typeof StatusBar.setBackgroundColor === 'function') {
        StatusBar.setBackgroundColor({ color: bgHex }).catch(() => {});
      }
    } catch {
      // ignore
    }
  }

  function hideSplashScreen() {
    if (!isNative()) return;
    const SplashScreen = getPlugin('SplashScreen');
    if (SplashScreen && typeof SplashScreen.hide === 'function') {
      SplashScreen.hide().catch(() => {});
    }
  }

  function hasFocusModePlugin() {
    return Boolean(isNative() && getPlugin('FocusMode'));
  }

  async function enablePowerSave(options) {
    if (!isNative()) return false;
    const FocusMode = getPlugin('FocusMode');
    if (!FocusMode || typeof FocusMode.enablePowerSave !== 'function') return false;
    const opts = options || {};
    try {
      await FocusMode.enablePowerSave({
        dimBrightness: opts.dimBrightness !== false,
        enableProximity: opts.enableProximity !== false
      });
      return true;
    } catch {
      return false;
    }
  }

  async function disablePowerSave() {
    if (!isNative()) return false;
    const FocusMode = getPlugin('FocusMode');
    if (!FocusMode || typeof FocusMode.disablePowerSave !== 'function') return false;
    try {
      await FocusMode.disablePowerSave();
      return true;
    } catch {
      return false;
    }
  }

  async function setKeepScreenAwake(enabled) {
    if (!isNative()) return false;
    const FocusMode = getPlugin('FocusMode');
    if (!FocusMode || typeof FocusMode.setKeepScreenAwake !== 'function') return false;
    try {
      await FocusMode.setKeepScreenAwake({ enabled: Boolean(enabled) });
      return true;
    } catch {
      return false;
    }
  }

  function init(callbacks) {
    if (initialized) return;
    initialized = true;

    const cb = callbacks || {};
    const platform = getPlatform();
    if (typeof document !== 'undefined' && document.documentElement) {
      if (isNative()) {
        document.documentElement.classList.add('is-native-app', `platform-${platform}`);
      }
    }

    if (!isNative()) return;

    const FocusMode = getPlugin('FocusMode');
    if (FocusMode && typeof FocusMode.addListener === 'function') {
      FocusMode.addListener('focusStateChange', (ev) => {
        if (typeof cb.onFocusStateChange === 'function') {
          try {
            cb.onFocusStateChange(ev || {});
          } catch (err) {
            console.error('[Native.focusStateChange] Error:', err);
          }
        }
      });
    }

    const AppPlugin = getPlugin('App');
    if (AppPlugin && typeof AppPlugin.addListener === 'function') {
      // OS-level foreground/background lifecycle for rock-solid timer away blocking
      AppPlugin.addListener('appStateChange', (state) => {
        // When iOS FocusModePlugin is active, focusStateChange handles active/away with lock distinction
        if (FocusMode && typeof cb.onFocusStateChange === 'function') return;
        if (typeof cb.onAppStateChange === 'function') {
          try {
            cb.onAppStateChange(Boolean(state && state.isActive));
          } catch (err) {
            console.error('[Native.appStateChange] Error:', err);
          }
        }
      });

      // Custom URL scheme deep links (e.g. mygodsaeng://auth#kakao_auth=...)
      AppPlugin.addListener('appUrlOpen', (event) => {
        const url = event && event.url ? String(event.url) : '';
        if (!url) return;
        closeBrowser();
        if (typeof cb.onDeepLink === 'function') {
          try {
            cb.onDeepLink(url);
          } catch (err) {
            console.error('[Native.appUrlOpen] Error:', err);
          }
        }
      });

      // Android hardware back button handling
      AppPlugin.addListener('backButton', (event) => {
        if (typeof cb.onBackButton === 'function') {
          const handled = cb.onBackButton(event);
          if (handled) return;
        }
        if (typeof AppPlugin.minimizeApp === 'function') {
          AppPlugin.minimizeApp().catch(() => {});
        } else if (typeof AppPlugin.exitApp === 'function') {
          AppPlugin.exitApp();
        }
      });
    }

    // Check if the app was cold-launched via a deep link URL
    if (AppPlugin && typeof AppPlugin.getLaunchUrl === 'function') {
      AppPlugin.getLaunchUrl().then((res) => {
        if (res && res.url && typeof cb.onDeepLink === 'function') {
          cb.onDeepLink(String(res.url));
        }
      }).catch(() => {});
    }

    setTimeout(hideSplashScreen, 200);
  }

  window.ExamLog.Native = {
    API_ORIGIN,
    APP_SCHEME,
    isNative,
    getPlatform,
    apiUrl,
    openExternalUrl,
    closeBrowser,
    hapticImpact,
    applyStatusBarTheme,
    hideSplashScreen,
    hasFocusModePlugin,
    enablePowerSave,
    disablePowerSave,
    setKeepScreenAwake,
    init
  };
})();
