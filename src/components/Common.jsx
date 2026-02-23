import React from 'react';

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

export const Input = ({ label, type = 'text', value, onChange, placeholder, ...props }) => (
    <div className="input-group" style={{ marginBottom: '1rem' }}>
        {label && <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--text-secondary)' }}>{label}</label>}
        <input
            type={type}
            value={value}
            onChange={onChange}
            placeholder={placeholder}
            style={{
                width: '100%',
                padding: '12px',
                borderRadius: '8px',
                border: '1px solid var(--glass-border)',
                backgroundColor: 'var(--surface-light)',
                color: 'var(--text-primary)',
                fontSize: '1rem'
            }}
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
