import React, { useState } from 'react';
import { StreetScorerLogoMark } from './Common';
import { LEGAL_EMAIL, legalStyles } from '../utils/legalConstants';

const APP_VERSION = import.meta.env.VITE_APP_VERSION || '1.0.3';
const CURRENT_YEAR = new Date().getFullYear();

const OPEN_SOURCE_PACKAGES = [
  { name: 'react', license: 'MIT', purpose: 'User interface library' },
  { name: 'react-dom', license: 'MIT', purpose: 'DOM rendering for React' },
  { name: 'firebase', license: 'Apache-2.0', purpose: 'Authentication, Firestore & cloud services' },
  { name: 'idb', license: 'ISC', purpose: 'Local IndexedDB offline persistence' },
  { name: 'html2pdf.js', license: 'MIT', purpose: 'Scorecard PDF export' },
  { name: 'vite', license: 'MIT', purpose: 'Build toolchain' },
  { name: 'vite-plugin-pwa', license: 'MIT', purpose: 'Progressive Web App service worker support' },
  { name: 'tailwindcss', license: 'MIT', purpose: 'CSS utility tooling' },
];

const ChevronIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ color: 'var(--text-secondary)', flexShrink: 0 }}>
    <polyline points="9 18 15 12 9 6" />
  </svg>
);

const SectionIcon = ({ kind }) => {
  const props = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
  switch (kind) {
    case 'info':
      return <svg {...props}><circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" /></svg>;
    case 'sparkles':
      return <svg {...props}><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" /></svg>;
    case 'book':
      return <svg {...props}><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" /><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" /></svg>;
    case 'shield':
      return <svg {...props}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>;
    case 'file':
      return <svg {...props}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /></svg>;
    case 'mail':
      return <svg {...props}><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" /><polyline points="22,6 12,13 2,6" /></svg>;
    case 'feedback':
      return <svg {...props}><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>;
    case 'trash':
      return <svg {...props}><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6" /><path d="M14 11v6" /></svg>;
    case 'code':
      return <svg {...props}><polyline points="16 18 22 12 16 6" /><polyline points="8 6 2 12 8 18" /></svg>;
    case 'user':
    default:
      return <svg {...props}><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>;
  }
};

const SUBPAGE_TITLES = {
  overview: 'About StreetScorer',
  'whats-new': "What's New",
  support: 'Contact Support',
  feedback: 'Report a Problem / Send Feedback',
  'account-deletion': 'Account Deletion',
  licenses: 'Open-source Licenses',
  developer: 'Developer Information',
};

export const AboutModal = ({
  onClose,
  onOpenRules,
  onOpenPrivacy,
  onOpenTerms,
  initialSubpage = 'main',
}) => {
  const [subpage, setSubpage] = useState(initialSubpage);
  const [feedbackType, setFeedbackType] = useState('Bug Report');
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const [statusNotice, setStatusNotice] = useState(null);

  const openMailClient = (subject, body = '') => {
    try {
      const params = new URLSearchParams();
      if (subject) params.set('subject', subject);
      if (body) params.set('body', body);
      const query = params.toString();
      const mailtoUrl = `mailto:${LEGAL_EMAIL}${query ? `?${query}` : ''}`;
      const opened = window.open(mailtoUrl, '_self');
      if (opened === null) {
        setStatusNotice({
          type: 'error',
          text: `Could not launch your email app automatically. Please copy ${LEGAL_EMAIL} below.`,
        });
      } else {
        setStatusNotice({
          type: 'success',
          text: `Opening your email client to ${LEGAL_EMAIL}.`,
        });
      }
    } catch {
      setStatusNotice({
        type: 'error',
        text: `Unable to open an email client on this device. Copy ${LEGAL_EMAIL} instead.`,
      });
    }
  };

  const copyText = async (value, successLabel) => {
    try {
      if (!navigator?.clipboard?.writeText) {
        throw new Error('Clipboard unavailable');
      }
      await navigator.clipboard.writeText(value);
      setStatusNotice({ type: 'success', text: successLabel });
    } catch {
      setStatusNotice({
        type: 'error',
        text: `Clipboard access is blocked on this browser. Contact ${LEGAL_EMAIL} manually.`,
      });
    }
  };

  const handleFeedbackSubmit = (event) => {
    event.preventDefault();
    const trimmed = feedbackMessage.trim();
    if (!trimmed) {
      setStatusNotice({ type: 'error', text: 'Please describe the issue or feedback before sending.' });
      return;
    }
    const body = `${trimmed}\n\n---\nApp: Street Scorer v${APP_VERSION}`;
    openMailClient(`Street Scorer ${feedbackType} (v${APP_VERSION})`, body);
  };

  const navigateToSubpage = (target) => {
    setStatusNotice(null);
    if (target === 'rules') {
      if (typeof onOpenRules === 'function') {
        onOpenRules();
      } else {
        setStatusNotice({ type: 'error', text: 'Cricket Rules & Laws view is currently unavailable.' });
      }
      return;
    }
    if (target === 'privacy') {
      if (typeof onOpenPrivacy === 'function') {
        onOpenPrivacy();
      } else {
        setStatusNotice({ type: 'error', text: 'Privacy Policy view is currently unavailable.' });
      }
      return;
    }
    if (target === 'terms') {
      if (typeof onOpenTerms === 'function') {
        onOpenTerms();
      } else {
        setStatusNotice({ type: 'error', text: 'Terms & Conditions view is currently unavailable.' });
      }
      return;
    }
    setSubpage(target);
  };

  const sections = [
    {
      label: 'Application',
      items: [
        { id: 'overview', title: 'About StreetScorer', subtitle: 'Overview of features & scoring capabilities', icon: 'info' },
        { id: 'whats-new', title: "What's New", subtitle: `Release highlights & updates for v${APP_VERSION}`, icon: 'sparkles' },
        { id: 'rules', title: 'Cricket Rules & Laws', subtitle: 'Overs, extras, Free Hits & dismissal guide', icon: 'book' },
      ],
    },
    {
      label: 'Legal & Privacy',
      items: [
        { id: 'privacy', title: 'Privacy Policy', subtitle: 'How Street Scorer handles and protects data', icon: 'shield' },
        { id: 'terms', title: 'Terms & Conditions', subtitle: 'Rules & terms governing app usage', icon: 'file' },
      ],
    },
    {
      label: 'Support & Account',
      items: [
        { id: 'support', title: 'Contact Support', subtitle: LEGAL_EMAIL, icon: 'mail' },
        { id: 'feedback', title: 'Report a Problem / Send Feedback', subtitle: 'Share bug reports or feature suggestions', icon: 'feedback' },
        { id: 'account-deletion', title: 'Account Deletion', subtitle: 'How to delete your Street Scorer account', icon: 'trash' },
      ],
    },
    {
      label: 'Technical & Credits',
      items: [
        { id: 'licenses', title: 'Open-source Licenses', subtitle: 'Third-party libraries powering Street Scorer', icon: 'code' },
        { id: 'developer', title: 'Developer Information', subtitle: 'Independent Developer & build configuration', icon: 'user' },
      ],
    },
  ];

  const headerTitle = subpage === 'main' ? 'About StreetScorer' : (SUBPAGE_TITLES[subpage] || 'About StreetScorer');

  return (
    <div className="side-modal-overlay" onClick={onClose}>
      <div
        className="side-modal-card about-modal-card"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-modal-title"
      >
        <div className="side-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
            {subpage !== 'main' && (
              <button
                type="button"
                className="about-back-btn"
                onClick={() => {
                  setStatusNotice(null);
                  setSubpage('main');
                }}
                aria-label="Back to About StreetScorer"
              >
                ←
              </button>
            )}
            <h3 id="about-modal-title" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {headerTitle}
            </h3>
          </div>
          <button type="button" className="side-modal-close" onClick={onClose} aria-label="Close">
            Close
          </button>
        </div>

        <div className="side-modal-body">
          {subpage === 'main' && (
            <>
              <div className="about-hero-card">
                <div className="about-logo-badge">
                  <StreetScorerLogoMark size={40} />
                </div>
                <h2 className="about-app-title">StreetScorer</h2>
                <p className="about-tagline">Smart Cricket Scoring</p>
                <span className="about-version-pill">Version v{APP_VERSION}</span>
                <p className="about-description">
                  Record ball-by-ball live cricket scores, organize matches and tournaments, manage teams and venues,
                  and track player performance statistics across local and cloud-synced games.
                </p>
              </div>

              {statusNotice && (
                <div role="status" className={`about-feedback-status ${statusNotice.type}`}>
                  {statusNotice.text}
                </div>
              )}

              {sections.map((group) => (
                <div key={group.label} className="about-section-group">
                  <div className="about-section-label">{group.label}</div>
                  <div className="about-card-list">
                    {group.items.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="about-list-item"
                        onClick={() => navigateToSubpage(item.id)}
                      >
                        <span className="about-item-icon">
                          <SectionIcon kind={item.icon} />
                        </span>
                        <span className="about-item-text">
                          <div className="about-item-title">{item.title}</div>
                          <div className="about-item-subtitle">{item.subtitle}</div>
                        </span>
                        <ChevronIcon />
                      </button>
                    ))}
                  </div>
                </div>
              ))}

              <footer className="about-footer">
                © {CURRENT_YEAR} Street Scorer. All rights reserved.
              </footer>
            </>
          )}

          {subpage === 'overview' && (
            <div className="about-subpage">
              <div className="about-panel">
                <h4>Smart Cricket Scoring (v{APP_VERSION})</h4>
                <p>
                  Street Scorer is a mobile-first cricket scoring Progressive Web App built for street, club, and
                  tournament cricket. It works reliably offline using local device storage and supports optional cloud
                  synchronization when signed in.
                </p>
              </div>
              <div className="about-panel">
                <h4>Key Capabilities</h4>
                <ul>
                  <li><strong>Live Scoring:</strong> Ball-by-ball runs, extras (WD, NB, BY, LB), Free Hits, undo, batter swap, and automatic innings transitions.</li>
                  <li><strong>Match Management:</strong> Quick Guest Matches, scheduled matches, pre-match Playing XI &amp; toss setup, full scorecards, and PDF export.</li>
                  <li><strong>Tournaments:</strong> League, Knockout, and Groups + Knockout formats with fixtures, standings, and public viewer pages.</li>
                  <li><strong>Player Statistics:</strong> Career batting and bowling records, MVP calculations, achievements, and area/city leaderboards.</li>
                </ul>
              </div>
            </div>
          )}

          {subpage === 'whats-new' && (
            <div className="about-subpage">
              <div className="about-panel">
                <h4>Version v{APP_VERSION} Highlights</h4>
                <ul>
                  <li>Clean white and cricket-green Light Theme across Home, Profiles, Scorecards, Overs, and Charts, with Dark Mode toggle support.</li>
                  <li>Scoring Comparison worm chart, overs timeline, and enhanced player career profile views.</li>
                  <li>Organizer Match Schedule filtering for individually organized and tournament matches, including pre-match Playing XI and delete controls.</li>
                  <li>Area and city leaderboards, SVG Awards &amp; Achievements badges, and Grounds &amp; Venues directory.</li>
                  <li>Dedicated About, Cricket Rules &amp; Laws, Privacy Policy, and Terms &amp; Conditions pages.</li>
                </ul>
              </div>
            </div>
          )}

          {subpage === 'support' && (
            <div className="about-subpage">
              <div className="about-panel">
                <h4>Email Support</h4>
                <p>
                  Need help with scoring, tournaments, account sync, or a question about Street Scorer? Reach us directly at{' '}
                  <a href={`mailto:${LEGAL_EMAIL}`} style={legalStyles.link}>{LEGAL_EMAIL}</a>.
                </p>
                <p>
                  Please include your device/browser details and a brief summary of your question. Do not send passwords
                  or unnecessary sensitive information.
                </p>
                <div className="about-action-row">
                  <button
                    type="button"
                    className="about-action-btn primary"
                    onClick={() => openMailClient(`Street Scorer Support (v${APP_VERSION})`)}
                  >
                    Email Support
                  </button>
                  <button
                    type="button"
                    className="about-action-btn secondary"
                    onClick={() => copyText(LEGAL_EMAIL, `Copied ${LEGAL_EMAIL}`)}
                  >
                    Copy Email
                  </button>
                </div>
              </div>
              {statusNotice && (
                <div role="status" className={`about-feedback-status ${statusNotice.type}`}>
                  {statusNotice.text}
                </div>
              )}
            </div>
          )}

          {subpage === 'feedback' && (
            <div className="about-subpage">
              <form className="about-panel" onSubmit={handleFeedbackSubmit}>
                <h4>Send Feedback or Report an Issue</h4>
                <label style={{ display: 'grid', gap: '4px', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  Category
                  <select
                    value={feedbackType}
                    onChange={(e) => setFeedbackType(e.target.value)}
                    style={{
                      padding: '10px',
                      borderRadius: '8px',
                      border: '1px solid var(--border-subtle)',
                      background: 'var(--card-bg)',
                      color: 'var(--text-primary)',
                      fontFamily: 'inherit',
                    }}
                  >
                    <option value="Bug Report">Bug Report</option>
                    <option value="Feature Feedback">Feature Feedback</option>
                    <option value="General Inquiry">General Inquiry</option>
                  </select>
                </label>
                <label style={{ display: 'grid', gap: '4px', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  Details
                  <textarea
                    rows={4}
                    placeholder="Describe what happened or share your suggestion..."
                    value={feedbackMessage}
                    onChange={(e) => {
                      setFeedbackMessage(e.target.value);
                      if (statusNotice) setStatusNotice(null);
                    }}
                    style={{
                      padding: '10px',
                      borderRadius: '8px',
                      border: '1px solid var(--border-subtle)',
                      background: 'var(--card-bg)',
                      color: 'var(--text-primary)',
                      fontFamily: 'inherit',
                      resize: 'vertical',
                    }}
                  />
                </label>
                <p style={{ fontSize: '0.76rem' }}>
                  Reports are sent to {LEGAL_EMAIL} with app version v{APP_VERSION}.
                </p>
                <div className="about-action-row">
                  <button type="submit" className="about-action-btn primary">
                    Send via Email
                  </button>
                  <button
                    type="button"
                    className="about-action-btn secondary"
                    onClick={() => {
                      const trimmed = feedbackMessage.trim();
                      if (!trimmed) {
                        setStatusNotice({ type: 'error', text: 'Enter your message first before copying.' });
                        return;
                      }
                      copyText(
                        `[${feedbackType} - Street Scorer v${APP_VERSION}]\n${trimmed}\nSend to: ${LEGAL_EMAIL}`,
                        'Feedback report copied to clipboard.'
                      );
                    }}
                  >
                    Copy Report
                  </button>
                </div>
              </form>
              {statusNotice && (
                <div role="status" className={`about-feedback-status ${statusNotice.type}`}>
                  {statusNotice.text}
                </div>
              )}
            </div>
          )}

          {subpage === 'account-deletion' && (
            <div className="about-subpage">
              <div className="about-panel">
                <h4>Request Account Deletion</h4>
                <p>
                  To delete your Street Scorer account and associated personal data, send a request from your registered
                  email address to <a href={`mailto:${LEGAL_EMAIL}`} style={legalStyles.link}>{LEGAL_EMAIL}</a> with the
                  subject line <strong>&ldquo;Street Scorer Account Deletion Request&rdquo;</strong>.
                </p>
                <ul>
                  <li>We may verify your request before deleting account records to protect against unauthorized deletion.</li>
                  <li>Deleting your Street Scorer account does not delete your Google Account. You can also revoke app access in your Google Account settings.</li>
                  <li>Public match history may be retained or anonymized only as permitted by applicable law and our Privacy Policy.</li>
                </ul>
                <div className="about-action-row">
                  <button
                    type="button"
                    className="about-action-btn primary"
                    onClick={() =>
                      openMailClient(
                        'Street Scorer Account Deletion Request',
                        'Please delete my Street Scorer account and associated personal data.'
                      )
                    }
                  >
                    Request via Email
                  </button>
                  <button
                    type="button"
                    className="about-action-btn secondary"
                    onClick={() => copyText(LEGAL_EMAIL, `Copied ${LEGAL_EMAIL}`)}
                  >
                    Copy Support Email
                  </button>
                </div>
              </div>
              {statusNotice && (
                <div role="status" className={`about-feedback-status ${statusNotice.type}`}>
                  {statusNotice.text}
                </div>
              )}
            </div>
          )}

          {subpage === 'licenses' && (
            <div className="about-subpage">
              <div className="about-panel">
                <h4>Open-source Software Notices</h4>
                <p>Street Scorer uses the following verified open-source packages:</p>
                <div style={{ display: 'grid', gap: '8px', marginTop: '4px' }}>
                  {OPEN_SOURCE_PACKAGES.map((pkg) => (
                    <div
                      key={pkg.name}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '10px',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        background: 'var(--card-bg)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--text-primary)' }}>
                          {pkg.name}
                        </div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                          {pkg.purpose}
                        </div>
                      </div>
                      <span
                        style={{
                          flexShrink: 0,
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          padding: '3px 8px',
                          borderRadius: '999px',
                          background: 'var(--selected-bg)',
                          color: 'var(--selected-text)',
                        }}
                      >
                        {pkg.license}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {subpage === 'developer' && (
            <div className="about-subpage">
              <div className="about-panel">
                <h4>Developer &amp; App Configuration</h4>
                <div style={{ display: 'grid', gap: '6px', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                  <div><strong style={{ color: 'var(--text-primary)' }}>App Name:</strong> Street Scorer</div>
                  <div><strong style={{ color: 'var(--text-primary)' }}>Developer:</strong> Independent Developer</div>
                  <div><strong style={{ color: 'var(--text-primary)' }}>Installed Version:</strong> v{APP_VERSION}</div>
                  <div>
                    <strong style={{ color: 'var(--text-primary)' }}>Contact Email:</strong>{' '}
                    <a href={`mailto:${LEGAL_EMAIL}`} style={legalStyles.link}>{LEGAL_EMAIL}</a>
                  </div>
                </div>
              </div>
              <footer className="about-footer">
                © {CURRENT_YEAR} Street Scorer. All rights reserved.
              </footer>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
