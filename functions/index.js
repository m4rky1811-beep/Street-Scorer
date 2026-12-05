const { onCall, HttpsError } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

/**
 * Authenticated callable lookup for a registered StreetScorer user by 10-digit phone number.
 * Never returns private user fields (email, dob, mobileNumber, phoneNumber).
 */
exports.lookupRegisteredPlayerByPhone = onCall(async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  const normalized = String(request.data?.phoneNumber || '').replace(/\D/g, '').slice(-10);
  if (normalized.length !== 10) {
    throw new HttpsError('invalid-argument', 'A valid 10-digit phone number is required.');
  }

  const userSnap = await db
    .collection('users')
    .where('mobileNumber', '==', normalized)
    .limit(1)
    .get();

  let matchedUid = null;
  let playerId = null;
  let fallbackName = null;

  if (!userSnap.empty) {
    const userDoc = userSnap.docs[0];
    const userData = userDoc.data() || {};
    matchedUid = userDoc.id;
    playerId = userData.linkedPlayerId || null;
    fallbackName = userData.fullName || null;
  }

  if (!playerId) {
    const playerQuery = matchedUid
      ? await db.collection('players').where('userUid', '==', matchedUid).limit(1).get()
      : await db.collection('players').where('phoneNumber', '==', normalized).limit(1).get();

    if (!playerQuery.empty) {
      const pDoc = playerQuery.docs[0];
      const pData = pDoc.data() || {};
      if (pData.userUid) {
        playerId = pDoc.id;
        matchedUid = matchedUid || pData.userUid;
        fallbackName = fallbackName || pData.name || null;
      }
    }
  }

  if (!playerId) {
    return { found: false };
  }

  const publicSnap = await db.collection('publicPlayers').doc(playerId).get();
  if (publicSnap.exists) {
    const pub = publicSnap.data() || {};
    return {
      found: true,
      player: {
        id: playerId,
        name: pub.displayName || pub.username || fallbackName || 'Player',
        username: pub.username || null,
        profilePhotoUrl: pub.profilePhotoUrl || null,
        memberUid: matchedUid
      }
    };
  }

  const playerSnap = await db.collection('players').doc(playerId).get();
  if (!playerSnap.exists) {
    return { found: false };
  }
  const pData = playerSnap.data() || {};
  return {
    found: true,
    player: {
      id: playerId,
      name: pData.name || fallbackName || 'Player',
      username: pData.username || null,
      profilePhotoUrl: pData.profilePhotoUrl || null,
      memberUid: matchedUid || pData.userUid || null
    }
  };
});
