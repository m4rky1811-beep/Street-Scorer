import React, { useEffect, useId, useState } from 'react';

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
    const [typedValue, setTypedValue] = useState('');
    const titleId = useId();
    const descId = useId();

    useEffect(() => {
        setTypedValue('');
    }, [isOpen, requiredText]);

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
                                onChange={(event) => setTypedValue(event.target.value)}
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
