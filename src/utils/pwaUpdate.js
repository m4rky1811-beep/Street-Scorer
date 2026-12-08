import { registerSW } from 'virtual:pwa-register';

const UPDATE_CHECK_THROTTLE_MS = 5 * 60 * 1000;

let swRegistration = null;
let lastCheckAt = 0;
let needRefresh = false;
let updateSWFn = null;
let initialized = false;
const listeners = new Set();

const notifyListeners = () => {
    listeners.forEach(listener => {
        try {
            listener(needRefresh);
        } catch {
            // Ignore subscriber errors
        }
    });
};

const checkForUpdates = () => {
    if (!swRegistration) return;
    const now = Date.now();
    if (now - lastCheckAt < UPDATE_CHECK_THROTTLE_MS) return;
    lastCheckAt = now;
    swRegistration.update().catch(() => { });
};

export const initPwaUpdater = () => {
    if (initialized || typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    initialized = true;

    updateSWFn = registerSW({
        immediate: true,
        onNeedRefresh() {
            needRefresh = true;
            notifyListeners();
        },
        onRegisteredSW(_swUrl, registration) {
            if (!registration) return;
            swRegistration = registration;
            lastCheckAt = Date.now();
        }
    });

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
            checkForUpdates();
        }
    });
    window.addEventListener('focus', checkForUpdates);
};

export const subscribeToPwaUpdate = (listener) => {
    listeners.add(listener);
    listener(needRefresh);
    return () => {
        listeners.delete(listener);
    };
};

export const applyPwaUpdate = async () => {
    if (typeof updateSWFn === 'function') {
        await updateSWFn(true);
    }
};
