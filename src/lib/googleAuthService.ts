import {
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signOut,
  User,
} from 'firebase/auth';
import { auth } from './firebase';

export const SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/documents',
];

let isSigningIn = false;
// Access token disimpan HANYA di memori (tidak pernah di localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let cachedUser: User | null = null;

type AuthListener = (state: {
  user: User | null;
  accessToken: string | null;
  needsAuth: boolean;
}) => void;

const listeners = new Set<AuthListener>();

function notifyListeners() {
  const payload = {
    user: cachedUser,
    accessToken: cachedAccessToken,
    needsAuth: !cachedAccessToken,
  };
  listeners.forEach((cb) => {
    try {
      cb(payload);
    } catch {}
  });
}

function getFirebaseAuth() {
  return auth;
}

function createGoogleProvider() {
  const provider = new GoogleAuthProvider();
  SCOPES.forEach((scope) => provider.addScope(scope));
  provider.setCustomParameters({ prompt: 'select_account consent' });
  return provider;
}

let authUnsubscribe: (() => void) | null = null;
let redirectResultChecked = false;

async function processRedirectResult(
  onAuthSuccess?: (user: User, token: string) => void
): Promise<void> {
  if (redirectResultChecked) return;
  redirectResultChecked = true;
  const authInstance = getFirebaseAuth();
  try {
    isSigningIn = true;
    const result = await getRedirectResult(authInstance);
    if (result) {
      const credential = GoogleAuthProvider.credentialFromResult(result);
      cachedUser = result.user;
      if (credential?.accessToken) {
        cachedAccessToken = credential.accessToken;
      }
      notifyListeners();
      if (cachedUser && cachedAccessToken && onAuthSuccess) {
        onAuthSuccess(cachedUser, cachedAccessToken);
      }
    }
  } catch (error) {
    console.error('Google Sign-In redirect result error:', error);
  } finally {
    isSigningIn = false;
    notifyListeners();
  }
}

export function initGoogleAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
): () => void {
  void processRedirectResult(onAuthSuccess);

  if (!authUnsubscribe) {
    const authInstance = getFirebaseAuth();
    authUnsubscribe = onAuthStateChanged(authInstance, (user: User | null) => {
      cachedUser = user;
      if (user) {
        if (cachedAccessToken) {
          notifyListeners();
          if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
        } else if (!isSigningIn) {
          cachedAccessToken = null;
          notifyListeners();
          if (onAuthFailure) onAuthFailure();
        }
      } else {
        cachedAccessToken = null;
        notifyListeners();
        if (onAuthFailure) onAuthFailure();
      }
    });
  }

  return () => {
    // Biarkan singleton listener tetap aktif untuk konsistensi state memori
  };
}

export function subscribeGoogleAuthState(cb: AuthListener): () => void {
  listeners.add(cb);
  cb({
    user: cachedUser,
    accessToken: cachedAccessToken,
    needsAuth: !cachedAccessToken,
  });
  return () => {
    listeners.delete(cb);
  };
}

export async function googleSignIn(): Promise<{ user: User; accessToken: string }> {
  const authInstance = getFirebaseAuth();
  const provider = createGoogleProvider();
  try {
    isSigningIn = true;
    const result = await signInWithPopup(authInstance, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Gagal mendapatkan token akses Google Drive dari Google Sign-In.');
    }
    cachedUser = result.user;
    cachedAccessToken = credential.accessToken;
    notifyListeners();
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (error: any) {
    if (
      error?.code === 'auth/popup-blocked' ||
      error?.code === 'auth/cancelled-popup-request'
    ) {
      await signInWithRedirect(authInstance, provider);
      return await new Promise<{ user: User; accessToken: string }>(() => {});
    }
    console.error('Google Sign-In error:', error);
    throw error;
  } finally {
    isSigningIn = false;
  }
}

export async function getGoogleAccessToken(): Promise<string | null> {
  return cachedAccessToken;
}

export function clearGoogleAccessToken(): void {
  cachedAccessToken = null;
  notifyListeners();
}

export async function logoutGoogle(): Promise<void> {
  const auth = getFirebaseAuth();
  cachedAccessToken = null;
  cachedUser = null;
  await signOut(auth);
  notifyListeners();
}
