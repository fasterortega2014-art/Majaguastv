import { initializeApp, getApps, deleteApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  signOut,
  type User,
} from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIREBASE_DATABASE_ID = firebaseConfig.firestoreDatabaseId;
export const CLIENT_AUTH_DOMAIN = 'tv.majaguas.net16';
export const BOOTSTRAPPED_ADMIN_EMAIL = 'majaguas55@gmail.com';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;

export async function testConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function normalizeToSlugUsername(rawText: string): string {
  return rawText
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, '.')
    .replace(/[^a-z0-9._-]/g, '')
    .replace(/\.{2,}/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 40);
}

export function nameToUsername(firstName: string, lastName: string): string {
  return normalizeToSlugUsername(`${firstName} ${lastName}`);
}

export function usernameToAuthEmail(rawInput: string): string {
  const cleaned = rawInput.trim().toLowerCase();
  if (cleaned.includes('@')) {
    return cleaned;
  }
  const safeUser = normalizeToSlugUsername(cleaned);
  return `${safeUser}@${CLIENT_AUTH_DOMAIN}`;
}

export async function loginWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function loginWithUsernamePassword(
  usernameOrEmail: string,
  password: string
): Promise<User> {
  const email = usernameToAuthEmail(usernameOrEmail);
  const result = await signInWithEmailAndPassword(auth, email, password);
  return result.user;
}

export async function registerSubscriberWithNamePassword(
  firstName: string,
  lastName: string,
  password: string
): Promise<{ user: User; username: string; fullName: string; authEmail: string }> {
  const fullName = `${firstName.trim()} ${lastName.trim()}`.replace(/\s+/g, ' ').trim();
  const username = nameToUsername(firstName, lastName);
  if (username.length < 3) {
    throw new Error('Ingresa un nombre y apellido válidos (al menos 3 letras).');
  }
  const authEmail = usernameToAuthEmail(username);
  const credential = await createUserWithEmailAndPassword(auth, authEmail, password);
  await updateProfile(credential.user, { displayName: fullName }).catch(() => {});
  return { user: credential.user, username, fullName, authEmail };
}

export async function logoutFirebase(): Promise<void> {
  await signOut(auth);
}

/**
 * Uses a short-lived secondary Firebase App instance so the ISP Admin
 * remains signed into their primary Google session while creating a
 * subscriber's Email/Password login in Firebase Authentication.
 */
export async function provisionSubscriberAuthAccount(
  authEmail: string,
  password: string
): Promise<{ ok: boolean; uid: string; reason?: string }> {
  const appName = `subscriber-provisioner-${Date.now()}`;
  let secondaryApp: FirebaseApp | null = null;
  try {
    const existing = getApps().find((a) => a.name === appName);
    secondaryApp = existing ?? initializeApp(firebaseConfig, appName);
    const secondaryAuth = getAuth(secondaryApp);
    const credential = await createUserWithEmailAndPassword(secondaryAuth, authEmail, password);
    const uid = credential.user.uid;
    await signOut(secondaryAuth);
    return { ok: true, uid };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code: unknown }).code)
        : 'unknown';
    return { ok: false, uid: '', reason: code };
  } finally {
    if (secondaryApp) {
      await deleteApp(secondaryApp).catch(() => {});
    }
  }
}
