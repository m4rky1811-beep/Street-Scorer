import React, { useState, useEffect, useMemo, useRef } from 'react';

/**
 * AppTour.jsx
 * An interactive onboarding tour that highlights specific UI elements.
 */

export const AppTour = ({ onComplete, currentScreen, onNavigate }) => {
    const [stepIndex, setStepIndex] = useState(0);
    const [targetRect, setTargetRect] = useState(null);
    const [isVisible, setIsVisible] = useState(false);
    const [viewportSize, setViewportSize] = useState(() => ({
        width: typeof window !== 'undefined' ? window.innerWidth : 390,
        height: typeof window !== 'undefined' ? window.innerHeight : 844
    }));
    const tooltipRef = useRef(null);

    const steps = useMemo(() => [
        {
            target: null,
            title: 'Welcome to StreetScorer! 🏏',
            content: 'Score matches live, organize tournaments, manage teams, and run player auctions — all from one place.',
            placement: 'center'
        },
        {
            selector: '.home-start-card',
            title: 'Start a Match',
            content: 'Tap Start Match to score a quick street game or begin a scheduled tournament fixture.',
            placement: 'bottom'
        },
        {
            selector: 'nav.bottom-nav .nav-item:nth-of-type(3)',
            title: 'Tournaments',
            content: 'Create and manage leagues, knockouts, fixtures, and live points tables.',
            placement: 'top'
        },
        {
            selector: '.home-action-grid',
            title: 'My Teams & Shortcuts',
            content: 'Quickly access your teams, match history, stats, grounds, and player auctions right from Home.',
            placement: 'top'
        },
        {
            selector: 'nav.bottom-nav .nav-item:nth-of-type(4)',
            title: 'Your Profile & Career Stats',
            content: 'View your career batting and bowling stats, earned badges, and cloud-synced player profile.',
            placement: 'top',
            action: {
                label: 'Open Profile',
                screen: 'my-profile'
            }
        }
    ], []);

    useEffect(() => {
        let remeasureTimer = null;

        const measureElement = (element) => {
            const rect = element.getBoundingClientRect();
            setTargetRect(rect);
            setIsVisible(true);
            setViewportSize({ width: window.innerWidth, height: window.innerHeight });
        };

        const updateTarget = () => {
            const currentStep = steps[stepIndex];
            setViewportSize({ width: window.innerWidth, height: window.innerHeight });

            if (!currentStep?.selector) {
                setTargetRect(null);
                setIsVisible(true);
                return;
            }

            const element = document.querySelector(currentStep.selector);
            if (!element) {
                // Gracefully display centered tooltip if target is unavailable
                setTargetRect(null);
                setIsVisible(true);
                return;
            }

            const initialRect = element.getBoundingClientRect();
            const outOfView = initialRect.top < 16 || initialRect.bottom > window.innerHeight - 16;

            if (outOfView) {
                element.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
                remeasureTimer = setTimeout(() => {
                    const freshEl = document.querySelector(currentStep.selector);
                    if (freshEl) measureElement(freshEl);
                }, 240);
            } else {
                measureElement(element);
            }
        };

        const timer = setTimeout(updateTarget, 100);
        window.addEventListener('resize', updateTarget);

        return () => {
            clearTimeout(timer);
            if (remeasureTimer) clearTimeout(remeasureTimer);
            window.removeEventListener('resize', updateTarget);
        };
    }, [stepIndex, steps, currentScreen]);

    const handleNext = () => {
        if (stepIndex < steps.length - 1) {
            setStepIndex(stepIndex + 1);
        } else {
            finishTour();
        }
    };

    const handleBack = () => {
        if (stepIndex > 0) {
            setStepIndex(stepIndex - 1);
        }
    };

    const finishTour = () => {
        try {
            localStorage.setItem('appTourCompleted', 'true');
        } catch (e) {
            console.warn('Could not save tour state:', e);
        }
        onComplete();
    };

    const currentStep = steps[stepIndex];

    if (!isVisible && currentStep?.selector) return null;

    const getTooltipPositionStyle = () => {
        if (!targetRect || currentStep.placement === 'center') {
            return {
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%)',
                animation: 'tourFadeIn 0.3s ease-out'
            };
        }

        const margin = 16;
        const estimatedHeight = tooltipRef.current?.offsetHeight || 235;
        const spaceAbove = targetRect.top - margin;
        const spaceBelow = viewportSize.height - targetRect.bottom - margin;

        if (currentStep.placement === 'top') {
            if (spaceAbove >= estimatedHeight) {
                return {
                    left: '50%',
                    bottom: `${Math.max(margin, viewportSize.height - targetRect.top + 14)}px`,
                    transform: 'translateX(-50%)'
                };
            }
            if (spaceBelow >= estimatedHeight) {
                return {
                    left: '50%',
                    top: `${Math.min(viewportSize.height - estimatedHeight - margin, targetRect.bottom + 14)}px`,
                    transform: 'translateX(-50%)'
                };
            }
        } else {
            if (spaceBelow >= estimatedHeight) {
                return {
                    left: '50%',
                    top: `${Math.max(margin, targetRect.bottom + 14)}px`,
                    transform: 'translateX(-50%)'
                };
            }
            if (spaceAbove >= estimatedHeight) {
                return {
                    left: '50%',
                    bottom: `${Math.max(margin, viewportSize.height - targetRect.top + 14)}px`,
                    transform: 'translateX(-50%)'
                };
            }
        }

        return {
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)'
        };
    };

    return (
        <div
            className="app-tour-overlay"
            style={{
                position: 'fixed',
                inset: 0,
                zIndex: 9999,
                pointerEvents: 'none',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center'
            }}
        >
            {/* Backdrop with Spotlight Cutout */}
            <svg
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'auto' }}
                onClick={(e) => e.stopPropagation()}
            >
                <defs>
                    <mask id="tour-mask">
                        <rect width="100%" height="100%" fill="white" />
                        {targetRect && (
                            <rect
                                x={targetRect.x - 6}
                                y={targetRect.y - 6}
                                width={targetRect.width + 12}
                                height={targetRect.height + 12}
                                rx="14"
                                fill="black"
                            />
                        )}
                    </mask>
                    <filter id="tour-glow">
                        <feGaussianBlur stdDeviation="3" result="blur" />
                        <feComposite in="SourceGraphic" in2="blur" operator="over" />
                    </filter>
                </defs>
                <rect width="100%" height="100%" fill="rgba(0, 0, 0, 0.78)" mask="url(#tour-mask)" />
                {targetRect && (
                    <rect
                        x={targetRect.x - 6}
                        y={targetRect.y - 6}
                        width={targetRect.width + 12}
                        height={targetRect.height + 12}
                        rx="14"
                        fill="none"
                        stroke="var(--primary)"
                        strokeWidth="2"
                        className="tour-highlight-pulse"
                        style={{ filter: 'url(#tour-glow)' }}
                    />
                )}
            </svg>

            {/* Tooltip Card */}
            <div
                ref={tooltipRef}
                className="tour-tooltip"
                style={{
                    position: 'absolute',
                    pointerEvents: 'auto',
                    background: 'var(--card-bg)',
                    border: '1.5px solid var(--primary)',
                    borderRadius: '16px',
                    padding: '18px',
                    width: 'min(336px, calc(100vw - 28px))',
                    maxHeight: 'calc(100vh - 32px)',
                    overflowY: 'auto',
                    boxShadow: '0 18px 40px rgba(0, 0, 0, 0.35)',
                    zIndex: 10000,
                    transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
                    ...getTooltipPositionStyle()
                }}
            >
                <div style={{ marginBottom: '10px' }}>
                    <div
                        className="tour-step-kicker"
                        style={{
                            fontSize: '0.68rem',
                            fontWeight: 800,
                            textTransform: 'uppercase',
                            marginBottom: '4px',
                            letterSpacing: '0.08em'
                        }}
                    >
                        Step {stepIndex + 1} of {steps.length}
                    </div>
                    <h3 style={{ margin: 0, color: 'var(--text-primary)', fontSize: '1.08rem', fontWeight: 800 }}>
                        {currentStep.title}
                    </h3>
                </div>

                <p style={{ margin: '0 0 16px 0', color: 'var(--text-secondary)', fontSize: '0.88rem', lineHeight: 1.55 }}>
                    {currentStep.content}
                </p>

                {currentStep.action && (
                    <button
                        type="button"
                        className="tour-action-btn"
                        onClick={() => {
                            finishTour();
                            onNavigate(currentStep.action.screen);
                        }}
                    >
                        {currentStep.action.label}
                    </button>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                    <button
                        type="button"
                        onClick={finishTour}
                        style={{
                            background: 'none',
                            border: 'none',
                            color: 'var(--text-secondary)',
                            fontSize: '0.82rem',
                            cursor: 'pointer',
                            fontWeight: 600,
                            padding: '8px 4px'
                        }}
                    >
                        Skip Tour
                    </button>

                    <div style={{ display: 'flex', gap: '8px' }}>
                        {stepIndex > 0 && (
                            <button
                                type="button"
                                onClick={handleBack}
                                style={{
                                    background: 'transparent',
                                    border: '1px solid var(--glass-border)',
                                    color: 'var(--text-primary)',
                                    padding: '9px 15px',
                                    borderRadius: '10px',
                                    fontSize: '0.84rem',
                                    fontWeight: 700,
                                    cursor: 'pointer'
                                }}
                            >
                                Back
                            </button>
                        )}
                        <button
                            type="button"
                            className="tour-next-btn"
                            onClick={handleNext}
                        >
                            {stepIndex === steps.length - 1 ? 'Finish' : 'Next'}
                        </button>
                    </div>
                </div>
            </div>

            <style>{`
                .tour-step-kicker {
                    color: var(--primary);
                }
                [data-theme="light"] .tour-step-kicker {
                    color: #15803d;
                }
                .tour-action-btn {
                    width: 100%;
                    background: rgba(57, 255, 20, 0.12);
                    border: 1px solid var(--primary);
                    color: var(--primary);
                    padding: 10px 12px;
                    border-radius: 10px;
                    font-size: 0.85rem;
                    font-weight: 700;
                    cursor: pointer;
                    margin-bottom: 14px;
                    transition: background 0.2s ease;
                }
                [data-theme="light"] .tour-action-btn {
                    background: rgba(22, 163, 74, 0.1);
                    border-color: #16a34a;
                    color: #15803d;
                }
                .tour-next-btn {
                    background: var(--primary);
                    border: none;
                    color: #0b1220;
                    padding: 9px 20px;
                    border-radius: 10px;
                    font-size: 0.84rem;
                    font-weight: 800;
                    cursor: pointer;
                    transition: opacity 0.2s ease;
                }
                [data-theme="light"] .tour-next-btn {
                    background: #16a34a;
                    color: #ffffff;
                }
                @keyframes tourFadeIn {
                    from { transform: translate(-50%, -44%); opacity: 0; }
                    to { transform: translate(-50%, -50%); opacity: 1; }
                }
                .tour-highlight-pulse {
                    animation: tourPulse 2s infinite;
                }
                @keyframes tourPulse {
                    0% { transform: scale(1); opacity: 1; }
                    50% { transform: scale(1.015); opacity: 0.85; }
                    100% { transform: scale(1); opacity: 1; }
                }
            `}</style>
        </div>
    );
};
