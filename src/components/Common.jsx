import React, { useEffect, useId, useState } from 'react';
import { useBackHandler } from '../utils/backNavigation';

export const StreetScorerLogoMark = ({ size = 22 }) => {
    const uid = useId();
    const topGradId = `ss-logo-top-${uid}`;
    const bottomGradId = `ss-logo-bottom-${uid}`;
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 32 32"
            fill="none"
            aria-hidden="true"
            style={{ flexShrink: 0, display: 'block' }}
        >
            <defs>
                <linearGradient id={topGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#9EF935" />
                    <stop offset="55%" stopColor="#39FF14" />
                    <stop offset="100%" stopColor="#16A34A" />
                </linearGradient>
                <linearGradient id={bottomGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#15803D" />
                    <stop offset="100%" stopColor="#16803D" />
                </linearGradient>
            </defs>
            <path
                d="M7 26H19.5C23.5 26 25.8 23.8 26.4 20.6C27 17.6 25.2 15.2 21.8 14.8L15.2 14L13.5 18.1L19.6 18.9C21.4 19.1 21.9 20.1 21.6 21.2C21.3 22.2 20.3 22.6 18.8 22.6H8.4Z"
                fill={`url(#${bottomGradId})`}
            />
            <path
                d="M25 6H12.5C8.5 6 6.2 8.2 5.6 11.4C5 14.4 6.8 16.8 10.2 17.2L18.8 18.2L20.5 14.1L12.4 13.1C10.6 12.9 10.1 11.9 10.4 10.8C10.7 9.8 11.7 9.4 13.2 9.4H23.6Z"
                fill={`url(#${topGradId})`}
            />
        </svg>
    );
};

export const Button = ({ children, onClick, variant = 'primary', className = '', ...props }) => {
    const baseClass = variant === 'primary' ? 'btn-primary' : 'btn-secondary';
    return (
        <button
            className={`${baseClass} ${className}`}
            onClick={onClick}
            {...props}
        >
            {children}
        </button>
    );
};

export const Card = ({ children, className = '', ...props }) => (
    <div className={`glass-card ${className}`} {...props}>
        {children}
    </div>
);

export const Input = ({ label, type = 'text', value, onChange, placeholder, className = '', style = {}, ...props }) => (
    <div className="input-group" style={{ marginBottom: '1rem' }}>
        {label && (
            <label style={{ display: 'block', marginBottom: '0.45rem', color: 'var(--text-primary)', fontSize: '0.88rem', fontWeight: 600 }}>
                {label}
            </label>
        )}
        <input
            type={type}
            value={value}
            onChange={onChange}
            placeholder={placeholder}
            className={`ss-input ${className}`.trim()}
            style={style}
            {...props}
        />
    </div>
);

export const EmptyState = ({ icon, title, description, children }) => (
    <div className="empty-state">
        {icon && <div className="empty-state-icon">{icon}</div>}
        <h3 className="empty-state-title">{title}</h3>
        {description && <p className="empty-state-desc">{description}</p>}
        {children}
    </div>
);

export const TeamAvatar = ({ name, logoUrl, color, size = '40px', fontSize = '1rem' }) => {
    const firstWord = name ? name.split(' ')[0] : '?';

    return (
        <div style={{
            width: size,
            height: size,
            borderRadius: '12px',
            background: color || 'var(--primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: fontSize,
            fontWeight: 'bold',
            color: 'white',
            overflow: 'hidden',
            flexShrink: 0,
            boxShadow: `0 4px 12px ${color || 'var(--primary)'}44`
        }}>
            {logoUrl ? (
                <img
                    src={logoUrl}
                    alt={name}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    onError={(e) => { e.target.style.display = 'none'; e.target.parentElement.innerHTML = firstWord.charAt(0); }}
                />
            ) : (
                <span>{firstWord.charAt(0).toUpperCase()}</span>
            )}
        </div>
    );
};

export const ConfirmDialog = ({
    isOpen,
    title = 'Confirm Action',
    message,
    confirmLabel = 'Confirm',
    cancelLabel = 'Cancel',
    variant = 'default',
    requiredText = '',
    inputLabel = '',
    inputPlaceholder = '',
    isProcessing = false,
    onConfirm,
    onCancel
}) => {
    const scopeKey = `${Boolean(isOpen)}:${requiredText}`;
    const [typedState, setTypedState] = useState({ scopeKey, value: '' });
    const typedValue = typedState.scopeKey === scopeKey ? typedState.value : '';
    const titleId = useId();
    const descId = useId();

    useEffect(() => {
        if (!isOpen) return undefined;
        const handleKeyDown = (event) => {
            if (event.key === 'Escape' && !isProcessing) {
                onCancel?.();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, isProcessing, onCancel]);

    useBackHandler(isOpen, () => {
        if (!isProcessing) {
            onCancel?.();
        }
        return true;
    });

    if (!isOpen) return null;

    const needsTypedMatch = Boolean(requiredText);
    const canConfirm = !isProcessing && (!needsTypedMatch || typedValue.trim() === requiredText);

    const handleSubmit = (event) => {
        event.preventDefault();
        if (!canConfirm) return;
        onConfirm?.();
    };

    return (
        <div
            className="modal-overlay ss-confirm-overlay"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget && !isProcessing) {
                    onCancel?.();
                }
            }}
        >
            <Card
                className="modal-content ss-confirm-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                aria-describedby={message ? descId : undefined}
                onClick={(event) => event.stopPropagation()}
            >
                <form onSubmit={handleSubmit}>
                    <h3 id={titleId} className="ss-confirm-title">{title}</h3>
                    {message && (
                        <p id={descId} className="ss-confirm-message">{message}</p>
                    )}

                    {needsTypedMatch && (
                        <div className="ss-confirm-input-wrap">
                            <Input
                                label={inputLabel || `Type ${requiredText} to confirm`}
                                value={typedValue}
                                onChange={(event) => setTypedState({ scopeKey, value: event.target.value })}
                                placeholder={inputPlaceholder || requiredText}
                                disabled={isProcessing}
                                autoFocus
                            />
                        </div>
                    )}

                    <div className="ss-confirm-actions">
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => !isProcessing && onCancel?.()}
                            disabled={isProcessing}
                            className="ss-confirm-btn"
                        >
                            {cancelLabel}
                        </Button>
                        <Button
                            type="submit"
                            disabled={!canConfirm}
                            className={`ss-confirm-btn ${variant === 'destructive' ? 'destructive-btn' : ''}`.trim()}
                        >
                            {isProcessing ? 'Processing...' : confirmLabel}
                        </Button>
                    </div>
                </form>
            </Card>
        </div>
    );
};
