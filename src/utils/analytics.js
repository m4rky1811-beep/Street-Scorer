/**
 * Simple analytics tracker for CricScorer.
 * Currently logs to console, but can be easily swapped for Firebase Analytics, Mixpanel, etc.
 */
export const trackEvent = (eventName, params = {}) => {
    // For now, we just log to console with a specific prefix.
    console.log(`[Analytics] Event: ${eventName}`, params);

    // In a real release, you would uncomment this:
    // logEvent(firebaseAnalytics, eventName, params);
};

export const ANALYTICS_EVENTS = {
    MATCH_STARTED: 'match_started',
    MATCH_COMPLETED: 'match_completed',
    TEAM_CREATED: 'team_created',
    TOURNAMENT_CREATED: 'tournament_created',
    SYNC_TRIGGERED: 'sync_triggered',
    LOGIN_SUCCESS: 'login_success',
    LOGOUT: 'logout',
    OFFLINE: 'offline_detected',
    ONLINE: 'online_detected'
};
