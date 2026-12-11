import React from 'react';
import { LEGAL_EMAIL, legalStyles } from '../utils/legalConstants';

export const LegalEmailLink = () => (
  <a href={`mailto:${LEGAL_EMAIL}`} style={legalStyles.link}>
    {LEGAL_EMAIL}
  </a>
);

export const LegalSection = ({ title, first = false, children }) => (
  <section
    style={
      first
        ? { ...legalStyles.section, borderTop: 'none', paddingTop: 0 }
        : legalStyles.section
    }
  >
    <h4 style={legalStyles.heading}>{title}</h4>
    {children}
  </section>
);

export const LegalModalShell = ({ title, titleId, onClose, onBack, children }) => (
  <div className="side-modal-overlay" onClick={onClose}>
    <div
      className="side-modal-card"
      style={{ maxWidth: '540px' }}
      onClick={(e) => e.stopPropagation()}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div className="side-modal-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
          {onBack && (
            <button
              type="button"
              className="about-back-btn"
              onClick={onBack}
              aria-label="Back to About StreetScorer"
            >
              ←
            </button>
          )}
          <h3 id={titleId} style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{title}</h3>
        </div>
        <button type="button" className="side-modal-close" onClick={onClose} aria-label="Close">
          Close
        </button>
      </div>
      <div className="side-modal-body" style={{ gap: '12px' }}>
        <div style={legalStyles.infoCard}>
          <div><strong style={legalStyles.label}>Effective Date:</strong> 10 December 2026</div>
          <div><strong style={legalStyles.label}>Last Updated:</strong> 10 December 2026</div>
          <div><strong style={legalStyles.label}>App Name:</strong> Street Scorer</div>
          <div><strong style={legalStyles.label}>Developer:</strong> Independent Developer</div>
          <div><strong style={legalStyles.label}>Contact Email:</strong> <LegalEmailLink /></div>
        </div>
        {children}
      </div>
    </div>
  </div>
);
