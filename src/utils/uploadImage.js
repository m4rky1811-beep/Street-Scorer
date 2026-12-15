import { ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { storage } from '../firebase';

const STORAGE_UPLOAD_TIMEOUT_MS = 8000;
const MAX_INLINE_DATA_URL_CHARS = 240000;
const USE_FIREBASE_STORAGE = import.meta.env.VITE_ENABLE_FIREBASE_STORAGE === 'true';

const getFileExtension = (file) => {
    const rawName = String(file?.name || '');
    if (rawName.includes('.')) {
        const ext = rawName.split('.').pop().trim().toLowerCase();
        if (ext && ext.length <= 5) return ext;
    }
    const mime = String(file?.type || '').toLowerCase();
    if (mime === 'image/png') return 'png';
    if (mime === 'image/webp') return 'webp';
    if (mime === 'image/gif') return 'gif';
    return 'jpg';
};

const loadImageElement = (file) => new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(img);
    };
    img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Could not decode selected image.'));
    };
    img.src = objectUrl;
});

const canvasToBlob = (canvas, mimeType, quality) => new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob || null), mimeType, quality);
});

const compressImage = async (file, maxDimension) => {
    const img = await loadImageElement(file);
    const srcWidth = img.naturalWidth || img.width;
    const srcHeight = img.naturalHeight || img.height;
    if (!srcWidth || !srcHeight) {
        throw new Error('Selected image has invalid dimensions.');
    }

    const scale = Math.min(1, maxDimension / Math.max(srcWidth, srcHeight));
    let width = Math.max(1, Math.round(srcWidth * scale));
    let height = Math.max(1, Math.round(srcHeight * scale));

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
        throw new Error('Canvas 2D context is unavailable.');
    }

    const preferWebp = file.type === 'image/png' || file.type === 'image/webp';
    const mimeOrder = preferWebp ? ['image/webp', 'image/jpeg'] : ['image/jpeg'];
    let chosenMime = 'image/jpeg';
    let dataUrl = '';
    let quality = 0.82;

    for (let attempt = 0; attempt < 4; attempt += 1) {
        canvas.width = width;
        canvas.height = height;
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        for (const mime of mimeOrder) {
            const candidate = canvas.toDataURL(mime, quality);
            if (candidate && candidate.startsWith(`data:${mime}`)) {
                chosenMime = mime;
                dataUrl = candidate;
                break;
            }
        }
        if (!dataUrl) {
            chosenMime = 'image/jpeg';
            dataUrl = canvas.toDataURL('image/jpeg', quality);
        }

        if (dataUrl.length <= MAX_INLINE_DATA_URL_CHARS) break;
        quality = Math.max(0.5, quality - 0.12);
        width = Math.max(160, Math.round(width * 0.78));
        height = Math.max(160, Math.round(height * 0.78));
    }

    const blob = await canvasToBlob(canvas, chosenMime, quality);
    return { blob, dataUrl, mimeType: chosenMime };
};

const uploadBlobToStorage = (blob, storageRef, mimeType) => new Promise((resolve, reject) => {
    const uploadTask = uploadBytesResumable(storageRef, blob, mimeType ? { contentType: mimeType } : undefined);
    let settled = false;

    const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
            uploadTask.cancel();
        } catch {
            // Ignore cancel errors
        }
        reject(new Error('Storage upload timed out.'));
    }, STORAGE_UPLOAD_TIMEOUT_MS);

    uploadTask.on(
        'state_changed',
        null,
        (error) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            reject(error);
        },
        async () => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            try {
                const url = await getDownloadURL(uploadTask.snapshot.ref);
                resolve(url);
            } catch (error) {
                reject(error);
            }
        }
    );
});

/**
 * Compresses and uploads an image file to Firebase Storage, falling back to a compact
 * compressed Data URL if Storage is unavailable or blocked.
 * @param {File} file - The image file to upload
 * @param {string} path - The folder path in storage (e.g., 'profiles', 'teamLogos')
 * @returns {Promise<string>} - The download URL or compressed Data URL of the image
 */
export const uploadImage = async (file, path) => {
    if (!file) throw new Error('No file provided');

    const maxDimension = path === 'tournamentBanners' ? 960 : 480;
    const { blob, dataUrl, mimeType } = await compressImage(file, maxDimension);

    if (!USE_FIREBASE_STORAGE && dataUrl) {
        return dataUrl;
    }

    const timestamp = Date.now();
    const extension = mimeType === 'image/webp' ? 'webp' : mimeType === 'image/jpeg' ? 'jpg' : getFileExtension(file);
    const filename = `${timestamp}_${Math.random().toString(36).substring(7)}.${extension}`;
    const storageRef = ref(storage, `${path}/${filename}`);

    try {
        return await uploadBlobToStorage(blob || file, storageRef, mimeType || file.type);
    } catch (error) {
        if (dataUrl) {
            console.warn('Firebase Storage upload unavailable, using compressed inline image:', error?.code || error?.message);
            return dataUrl;
        }
        console.error('Error uploading image to Firebase Storage:', error);
        throw error;
    }
};
