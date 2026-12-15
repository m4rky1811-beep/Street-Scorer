import React, { useCallback, useEffect, useRef } from 'react';

const LOAD_STALL_TIMEOUT_MS = 4000;
const MAX_PLAYBACK_SAFETY_MS = 15000;

/**
 * Full-screen cold-launch animated splash intro overlay.
 * Automatically dismisses on video end or on any load/playback failure.
 */
export const SplashIntro = ({ src = '/splash-intro.mp4', onComplete }) => {
    const videoRef = useRef(null);
    const finishedRef = useRef(false);
    const hasStartedRef = useRef(false);
    const loadTimeoutRef = useRef(null);
    const safetyTimeoutRef = useRef(null);
    const onCompleteRef = useRef(onComplete);
    onCompleteRef.current = onComplete;

    const hideNativeSplash = useCallback(() => {
        try {
            window.StreetScorerNativeSplash?.hide?.();
        } catch {
            // Ignore in browser environments where native bridge is absent
        }
    }, []);

    const finish = useCallback(() => {
        if (finishedRef.current) return;
        finishedRef.current = true;
        if (loadTimeoutRef.current) clearTimeout(loadTimeoutRef.current);
        if (safetyTimeoutRef.current) clearTimeout(safetyTimeoutRef.current);
        hideNativeSplash();
        onCompleteRef.current?.();
    }, [hideNativeSplash]);

    useEffect(() => {
        const video = videoRef.current;

        // If the video fails to start loading within 4s (e.g., missing file), continue to app
        loadTimeoutRef.current = setTimeout(() => {
            if (!hasStartedRef.current) {
                finish();
            }
        }, LOAD_STALL_TIMEOUT_MS);

        // Hard safety ceiling so a stalled WebView video can never block the app
        safetyTimeoutRef.current = setTimeout(() => {
            finish();
        }, MAX_PLAYBACK_SAFETY_MS);

        if (video) {
            const playPromise = video.play();
            if (playPromise && typeof playPromise.catch === 'function') {
                playPromise.catch((err) => {
                    if (err?.name !== 'AbortError') {
                        finish();
                    }
                });
            }
        }

        return () => {
            if (loadTimeoutRef.current) clearTimeout(loadTimeoutRef.current);
            if (safetyTimeoutRef.current) clearTimeout(safetyTimeoutRef.current);
            if (video) {
                try {
                    video.pause();
                    video.removeAttribute('src');
                    video.load();
                } catch {
                    // Ignore cleanup errors
                }
            }
        };
    }, [finish]);

    const handlePlaying = () => {
        hasStartedRef.current = true;
        hideNativeSplash();
        if (loadTimeoutRef.current) {
            clearTimeout(loadTimeoutRef.current);
            loadTimeoutRef.current = null;
        }
    };

    return (
        <div
            className="splash-intro-overlay"
            aria-label="StreetScorer intro"
            style={{
                position: 'fixed',
                inset: 0,
                zIndex: 99999,
                backgroundColor: '#000000',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '100vw',
                height: '100dvh',
                overflow: 'hidden',
                paddingTop: 'env(safe-area-inset-top, 0px)',
                paddingRight: 'env(safe-area-inset-right, 0px)',
                paddingBottom: 'env(safe-area-inset-bottom, 0px)',
                paddingLeft: 'env(safe-area-inset-left, 0px)',
                boxSizing: 'border-box'
            }}
        >
            <video
                ref={videoRef}
                src={src}
                autoPlay
                muted
                playsInline
                controls={false}
                disablePictureInPicture
                preload="auto"
                onPlaying={handlePlaying}
                onLoadedData={handlePlaying}
                onEnded={finish}
                onError={finish}
                style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'contain',
                    display: 'block',
                    backgroundColor: '#000000',
                    pointerEvents: 'none'
                }}
            />
        </div>
    );
};
