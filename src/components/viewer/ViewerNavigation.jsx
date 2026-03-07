import React from 'react';

export const ViewerNavigation = ({ activeTab, onTabChange }) => {
    const tabs = [
        { id: 'MATCHES', label: 'MATCHES', icon: '🏏' },
        { id: 'TABLE', label: 'TABLE', icon: '📊' },
        { id: 'STATS', label: 'STATS', icon: '📈' },
        { id: 'INFO', label: 'INFO', icon: 'ℹ️' }
    ];

    return (
        <nav className="viewer-nav">
            {tabs.map(tab => (
                <button
                    key={tab.id}
                    className={`nav-item ${activeTab === tab.id ? 'active' : ''}`}
                    onClick={() => onTabChange(tab.id)}
                >
                    <div className="nav-indicator" />
                    <span className="nav-icon">{tab.icon}</span>
                    <span>{tab.label}</span>
                </button>
            ))}
        </nav>
    );
};
