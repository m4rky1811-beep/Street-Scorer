import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

const ToastContext = createContext(null);

const DEFAULT_DURATION_MS = 3200;

export const ToastProvider = ({ children }) => {
    const [toast, setToast] = useState(null);
    const timerRef = useRef(null);

    const dismissToast = useCallback(() => {
        if (timerRef.current) {
            clearTimeout(timerRef.current);
            timerRef.current = null;
        }
        setToast(null);
    }, []);

    const showToast = useCallback((message, options = 'info') => {
        if (!message) return;
        const normalized = typeof options === 'string'
            ? { type: options, duration: DEFAULT_DURATION_MS }
            : { type: options?.type || 'info', duration: options?.duration ?? DEFAULT_DURATION_MS };

        if (timerRef.current) {
            clearTimeout(timerRef.current);
            timerRef.current = null;
        }

        const id = Date.now();
        setToast({ id, message: String(message), type: normalized.type });

        if (normalized.duration > 0) {
            timerRef.current = setTimeout(() => {
                timerRef.current = null;
                setToast(null);
            }, normalized.duration);
        }
    }, []);

    useEffect(() => () => {
        if (timerRef.current) clearTimeout(timerRef.current);
    }, []);

    const contextValue = useMemo(() => ({ showToast, dismissToast }), [showToast, dismissToast]);
    const isUrgent = toast?.type === 'error' || toast?.type === 'warning';

    return (
        <ToastContext.Provider value={contextValue}>
            {children}
            {toast && (
                <div
                    className={`ss-toast ss-toast-${toast.type}`}
                    role={isUrgent ? 'alert' : 'status'}
                    aria-live={isUrgent ? 'assertive' : 'polite'}
                >
                    <span className="ss-toast-dot" aria-hidden="true" />
                    <span className="ss-toast-message">{toast.message}</span>
                    <button
                        type="button"
                        className="ss-toast-close"
                        onClick={dismissToast}
                        aria-label="Dismiss notification"
                    >
                        ×
                    </button>
                </div>
            )}
        </ToastContext.Provider>
    );
};

export const useToast = () => {
    const ctx = useContext(ToastContext);
    if (!ctx) {
        throw new Error('useToast must be used within a ToastProvider');
    }
    return ctx;
};
