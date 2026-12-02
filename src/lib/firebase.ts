import { initializeApp, getApps } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const firestoreDb = getFirestore(app, firebaseConfig.firestoreDatabaseId);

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
  path: string | null,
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

async function testConnection() {
  try {
    await getDocFromServer(doc(firestoreDb, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/presentations',
] as const;

export const googleAuthProvider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  googleAuthProvider.addScope(scope);
}
googleAuthProvider.setCustomParameters({
  prompt: 'select_account',
});

// Strict in-memory cache for Google Workspace OAuth access token (never stored in localStorage/sessionStorage)
let isSigningIn = false;
let cachedWorkspaceAccessToken: string | null = null;
const tokenListeners = new Set<(token: string | null, user: User | null) => void>();

function notifyTokenListeners(token: string | null, user: User | null) {
  for (const listener of tokenListeners) {
    try {
      listener(token, user);
    } catch {
      // ignore subscriber errors
    }
  }
}

onAuthStateChanged(auth, (user) => {
  if (!user) {
    cachedWorkspaceAccessToken = null;
    notifyTokenListeners(null, null);
  } else if (!isSigningIn) {
    notifyTokenListeners(cachedWorkspaceAccessToken, user);
  }
});

export function subscribeWorkspaceAuth(
  listener: (token: string | null, user: User | null) => void,
): () => void {
  tokenListeners.add(listener);
  listener(cachedWorkspaceAccessToken, auth.currentUser);
  return () => {
    tokenListeners.delete(listener);
  };
}

export async function googleWorkspaceSignIn(): Promise<{
  user: User;
  accessToken: string;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, googleAuthProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'Không nhận được quyền truy cập Google Workspace. Vui lòng thử đăng nhập lại và chấp thuận các quyền cần thiết.',
      );
    }
    cachedWorkspaceAccessToken = credential.accessToken;
    notifyTokenListeners(cachedWorkspaceAccessToken, result.user);
    return { user: result.user, accessToken: cachedWorkspaceAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getWorkspaceAccessToken(): string | null {
  return cachedWorkspaceAccessToken;
}

export function clearWorkspaceAccessToken(): void {
  cachedWorkspaceAccessToken = null;
  notifyTokenListeners(null, auth.currentUser);
}

export async function workspaceSignOut(): Promise<void> {
  cachedWorkspaceAccessToken = null;
  await signOut(auth);
  notifyTokenListeners(null, null);
}

export function mapFirebaseAuthErrorVi(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const msg = err instanceof Error ? err.message : String(err || '');

  switch (code) {
    case 'auth/invalid-email':
      return 'Địa chỉ email không đúng định dạng.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email hoặc mật khẩu chưa đúng. Vui lòng kiểm tra lại.';
    case 'auth/email-already-in-use':
      return 'Email này đã được đăng ký tài khoản. Hãy chuyển sang tab Đăng nhập.';
    case 'auth/weak-password':
      return 'Mật khẩu quá yếu — cần ít nhất 6 ký tự (nên gồm chữ hoa, số).';
    case 'auth/too-many-requests':
      return 'Thử quá nhiều lần. Vui lòng đợi ít phút rồi thử lại.';
    case 'auth/operation-not-allowed':
      return 'Cổng Email/Mật khẩu chưa được bật trên dự án Firebase này. Hãy mở Firebase Console → Authentication → Sign-in method → bật Email/Password.';
    case 'auth/network-request-failed':
      return 'Không thể kết nối mạng tới máy chủ xác thực Firebase.';
    default:
      return msg || 'Không thể hoàn tất xác thực. Vui lòng thử lại.';
  }
}

export async function emailPasswordSignIn(email: string, password: string): Promise<User> {
  const cleanEmail = email.trim();
  if (!cleanEmail || !password) {
    throw new Error('Vui lòng nhập đầy đủ Email và Mật khẩu.');
  }
  try {
    const result = await signInWithEmailAndPassword(auth, cleanEmail, password);
    notifyTokenListeners(cachedWorkspaceAccessToken, result.user);
    return result.user;
  } catch (err) {
    throw new Error(mapFirebaseAuthErrorVi(err));
  }
}

export async function emailPasswordSignUp(
  email: string,
  password: string,
  displayName?: string,
): Promise<{ user: User; verificationSent: boolean }> {
  const cleanEmail = email.trim();
  if (!cleanEmail || password.length < 6) {
    throw new Error('Email hợp lệ và mật khẩu tối thiểu 6 ký tự là bắt buộc.');
  }
  try {
    const result = await createUserWithEmailAndPassword(auth, cleanEmail, password);
    if (displayName?.trim()) {
      await updateProfile(result.user, { displayName: displayName.trim().slice(0, 80) }).catch(() => {});
    }
    let verificationSent = false;
    try {
      await sendEmailVerification(result.user);
      verificationSent = true;
    } catch {
      verificationSent = false;
    }
    notifyTokenListeners(cachedWorkspaceAccessToken, result.user);
    return { user: result.user, verificationSent };
  } catch (err) {
    throw new Error(mapFirebaseAuthErrorVi(err));
  }
}

export async function emailPasswordReset(email: string): Promise<void> {
  const cleanEmail = email.trim();
  if (!cleanEmail) {
    throw new Error('Vui lòng nhập địa chỉ email để nhận liên kết đặt lại mật khẩu.');
  }
  try {
    await sendPasswordResetEmail(auth, cleanEmail);
  } catch (err) {
    throw new Error(mapFirebaseAuthErrorVi(err));
  }
}
