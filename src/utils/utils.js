/**
 * Generates a unique ID.
 * Uses crypto.randomUUID() if available (secure contexts like localhost/HTTPS).
 * Falls back to a high-entropy timestamp + random string for insecure contexts.
 */
export const generateId = () => {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
        return crypto.randomUUID();
    }

    // Robust fallback for insecure contexts
    // Format: [timestamp-in-base36]-[random-part-in-base36]-[more-randomness]
    const timestamp = Date.now().toString(36);
    const randomPart1 = Math.random().toString(36).substring(2, 10);
    const randomPart2 = Math.random().toString(36).substring(2, 10);

    return `${timestamp}-${randomPart1}-${randomPart2}`;
};

/**
 * Formats a match or tournament stage key (e.g., SEMI_FINAL) into Title Case text.
 */
export const formatStageLabel = (stage) => {
    const raw = String(stage || '').trim();
    if (!raw) return '';
    return raw
        .replace(/_/g, ' ')
        .toLowerCase()
        .replace(/\b\w/g, (ch) => ch.toUpperCase());
};
