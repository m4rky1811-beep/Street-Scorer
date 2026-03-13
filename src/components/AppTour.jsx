import React, { useState, useEffect, useRef, useMemo } from 'react';

/**
 * AppTour.jsx
 * An interactive onboarding tour that highlights specific UI elements.
 */

export const AppTour = ({ onComplete, currentScreen, onNavigate }) => {
    const [stepIndex, setStepIndex] = useState(0);
    const [targetRect, setTargetRect] = useState(null);
    const [isVisible, setIsVisible] = useState(false);

    const steps = useMemo(() => [
        {
            target: null, // Welcome step (center)
            title: "Welcome to StreetScorer! 🏏",
            content: "Let's take a quick 1-minute tour of the features that will help you track your cricket like a pro.",
            placement: 'center'
        },
        {
            selector: '.welcome-screen button:nth-of-type(2)',
            title: "Quick Scoring",
            content: "Tap here to start a quick match. It's fast, simple, and perfect for the streets.",
            placement: 'bottom'
        },
        {
            selector: 'nav .nav-item:nth-of-type(2)',
            title: "Tournaments",
            content: "Organize leagues, track points tables, and generate semi-finals or finals automatically.",
            placement: 'top'
        },
        {
            selector: 'nav .nav-item:nth-of-type(3)',
            title: "Manage Teams",
            content: "Build your squads, add players, and view their career stats in one place.",
            placement: 'top'
        },
        {
            selector: '.main-header div:has(span)', // Target the user greeting/avatar area
            title: "Your Profile",
            content: "Sync your data to the cloud so you never lose your progress, even if you change phones.",
            placement: 'bottom',
            action: {
                label: "Set Up Profile Now",
                screen: 'player-profile-setup'
            }
        }
    ], []);

    useEffect(() => {
        const updateTarget = () => {
            const currentStep = steps[stepIndex];
            if (!currentStep.selector) {
                setTargetRect(null);
                setIsVisible(true);
                return;
            }

            const element = document.querySelector(currentStep.selector);
            if (element) {
                const rect = element.getBoundingClientRect();
                setTargetRect(rect);
                setIsVisible(true);
            } else {
                // For the profile step, if not found (guest mode), we can show it centered or skip it
                // For now, let's show it centered so the user still reads the tip
                setTargetRect(null);
                setIsVisible(true); 
            }
        };

        const timer = setTimeout(updateTarget, 100);
        window.addEventListener('resize', updateTarget);
        
        return () => {
            clearTimeout(timer);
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
            console.warn("Could not save tour state:", e);
        }
        onComplete();
    };

    const currentStep = steps[stepIndex];

    if (!isVisible && currentStep.selector) return null;

    return (
        <div className="app-tour-overlay" style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            pointerEvents: 'none',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center'
        }}>
            {/* Dark Backdrop with Cutout */}
            <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'auto' }} onClick={(e) => e.stopPropagation()}>
                <defs>
                    <mask id="tour-mask">
                        <rect width="100%" height="100%" fill="white" />
                        {targetRect && (
                            <rect 
                                x={targetRect.x - 8} 
                                y={targetRect.y - 8} 
                                width={targetRect.width + 16} 
                                height={targetRect.height + 16} 
                                rx="12" 
                                fill="black" 
                            />
                        )}
                    </mask>
                    <filter id="tour-glow">
                        <feGaussianBlur stdDeviation="3" result="blur" />
                        <feComposite in="SourceGraphic" in2="blur" operator="over" />
                    </filter>
                </defs>
                <rect width="100%" height="100%" fill="rgba(0,0,0,0.85)" mask="url(#tour-mask)" />
                {targetRect && (
                    <rect 
                        x={targetRect.x - 8} 
                        y={targetRect.y - 8} 
                        width={targetRect.width + 16} 
                        height={targetRect.height + 16} 
                        rx="12" 
                        fill="none" 
                        stroke="var(--stadium-highlight)" 
                        strokeWidth="2"
                        className="tour-highlight-pulse"
                        style={{ filter: 'url(#tour-glow)' }}
                    />
                )}
            </svg>

            {/* Tooltip Card */}
            <div 
                className="tour-tooltip"
                style={{
                    position: 'absolute',
                    pointerEvents: 'auto',
                    backgroundColor: '#1a1d21',
                    border: '1px solid var(--stadium-highlight)',
                    borderRadius: '16px',
                    padding: '20px',
                    width: 'min(320px, 90vw)',
                    boxShadow: '0 20px 40px rgba(0,0,0,0.5)',
                    zIndex: 10000,
                    // Basic positioning logic
                    ...(currentStep.placement === 'center' ? {
                        top: '50%',
                        left: '50%',
                        transform: 'translate(-50%, -50%)',
                        animation: 'tourFadeIn 0.4s ease-out'
                    } : targetRect ? {
                        left: '50%',
                        transform: 'translateX(-50%)',
                        ...(currentStep.placement === 'top' ? {
                            bottom: `calc(100vh - ${targetRect.top - 20}px)`
                        } : {
                            top: `${targetRect.bottom + 20}px`
                        }),
                        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)'
                    } : {})
                }}
            >
                <div style={{ marginBottom: '12px' }}>
                    <div style={{ fontSize: '0.65rem', fontWeight: 900, color: 'var(--stadium-highlight)', textTransform: 'uppercase', marginBottom: '4px', letterSpacing: '1px' }}>
                        Step {stepIndex + 1} of {steps.length}
                    </div>
                    <h3 style={{ margin: 0, color: '#fff', fontSize: '1.1rem', fontWeight: 800 }}>{currentStep.title}</h3>
                </div>
                
                <p style={{ margin: '0 0 20px 0', color: 'rgba(255,255,255,0.7)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                    {currentStep.content}
                </p>

                {currentStep.action && (
                    <button 
                        onClick={() => {
                            finishTour();
                            onNavigate(currentStep.action.screen);
                        }}
                        style={{
                            width: '100%',
                            background: 'rgba(74, 222, 128, 0.1)',
                            border: '1px solid var(--stadium-highlight)',
                            color: 'var(--stadium-highlight)',
                            padding: '12px',
                            borderRadius: '12px',
                            fontSize: '0.85rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            marginBottom: '20px',
                            transition: 'all 0.3s ease'
                        }}
                        onMouseEnter={(e) => e.target.style.background = 'rgba(74, 222, 128, 0.2)'}
                        onMouseLeave={(e) => e.target.style.background = 'rgba(74, 222, 128, 0.1)'}
                    >
                        {currentStep.action.label}
                    </button>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <button 
                        onClick={finishTour}
                        style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.4)', fontSize: '0.85rem', cursor: 'pointer', fontWeight: 600, padding: '8px' }}
                    >
                        Skip Tour
                    </button>
                    
                    <div style={{ display: 'flex', gap: '10px' }}>
                        {stepIndex > 0 && (
                            <button 
                                onClick={handleBack}
                                style={{
                                    background: 'rgba(255,255,255,0.05)',
                                    border: '1px solid rgba(255,255,255,0.1)',
                                    color: '#fff',
                                    padding: '10px 18px',
                                    borderRadius: '12px',
                                    fontSize: '0.85rem',
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    transition: 'all 0.2s ease'
                                }}
                            >
                                Back
                            </button>
                        )}
                        <button 
                            onClick={handleNext}
                            style={{
                                background: 'var(--stadium-highlight)',
                                border: 'none',
                                color: '#000',
                                padding: '10px 24px',
                                borderRadius: '12px',
                                fontSize: '0.85rem',
                                fontWeight: 800,
                                cursor: 'pointer',
                                boxShadow: '0 8px 16px rgba(74, 222, 128, 0.25)',
                                transition: 'all 0.2s ease'
                            }}
                        >
                            {stepIndex === steps.length - 1 ? 'Finish' : 'Next'}
                        </button>
                    </div>
                </div>
                
                {/* Connector Arrow */}
                {targetRect && (
                     <div style={{
                        position: 'absolute',
                        left: '50%',
                        marginLeft: '-10px',
                        width: '0',
                        height: '0',
                        borderLeft: '10px solid transparent',
                        borderRight: '10px solid transparent',
                        ...(currentStep.placement === 'top' ? {
                            bottom: '-10px',
                            borderTop: '10px solid var(--stadium-highlight)'
                        } : {
                            top: '-10px',
                            borderBottom: '10px solid var(--stadium-highlight)'
                        })
                    }} />
                )}
            </div>

            <style>{`
                @keyframes tourFadeIn {
                    from { transform: translate(-50%, -40%); opacity: 0; }
                    to { transform: translate(-50%, -50%); opacity: 1; }
                }
                .tour-highlight-pulse {
                    animation: tourPulse 2s infinite;
                }
                @keyframes tourPulse {
                    0% { transform: scale(1); opacity: 1; }
                    50% { transform: scale(1.02); opacity: 0.8; }
                    100% { transform: scale(1); opacity: 1; }
                }
            `}</style>
        </div>
    );
};
