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
