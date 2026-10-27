// Firebase を使う部分。設定がある時だけ読み込まれる（動的 import）。
import { initializeApp } from 'firebase/app';
import type { FirebaseOptions } from 'firebase/app';
import {
  GoogleAuthProvider,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import type { Auth, User } from 'firebase/auth';
import {
  collection,
  connectFirestoreEmulator,
  deleteField,
  doc,
  initializeFirestore,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { Firestore, Unsubscribe } from 'firebase/firestore';
import type { Backend, BackendHandlers } from './backend.ts';
import type { DayDoc, Meta } from './types.ts';
import { mapDeletes } from './patch.ts';
import type { Patch } from './patch.ts';

export interface CloudUser {
  uid: string;
  email: string | null;
  name: string | null;
}

export interface Cloud {
  onUser(cb: (u: CloudUser | null) => void): void;
  signInGoogle(): Promise<void>;
  signInEmail(email: string, password: string, create: boolean): Promise<void>;
  resetPassword(email: string): Promise<void>;
  signOut(): Promise<void>;
  backend(uid: string): Backend;
  upload(uid: string, meta: Meta, days: Record<string, DayDoc>): Promise<void>;
  /** リダイレクト方式でログインした後のエラー（無ければ null） */
  redirectError: Promise<string | null>;
}

const AUTH_MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'メールアドレスかパスワードが違います',
  'auth/wrong-password': 'メールアドレスかパスワードが違います',
  'auth/user-not-found': 'このメールアドレスのアカウントがありません',
  'auth/email-already-in-use': 'このメールアドレスはすでに登録されています',
  'auth/weak-password': 'パスワードは6文字以上にしてください',
  'auth/invalid-email': 'メールアドレスの形式が正しくありません',
  'auth/missing-password': 'パスワードを入力してください',
  'auth/network-request-failed': 'ネットに接続できませんでした',
  'auth/too-many-requests': '試行回数が多すぎます。少し待ってから試してください',
  'auth/popup-closed-by-user': 'ログイン画面が閉じられました',
  'auth/unauthorized-domain': 'このURLがFirebaseの「承認済みドメイン」に登録されていません',
  'auth/operation-not-allowed': 'Firebaseでこのログイン方法が有効になっていません',
  'auth/configuration-not-found': 'Firebaseで Authentication が有効になっていません',
};

export function authMessage(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  if (code.startsWith('auth/api-key-not-valid')) return 'Firebaseの設定（apiKey）が正しくありません';
  return AUTH_MESSAGES[code] ?? `ログインできませんでした（${code || String(e)}）`;
}

function firestoreMessage(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  if (code === 'permission-denied') return '同期が拒否されました。Firestoreのセキュリティルールを確認してください';
  return `同期でエラーが起きました（${code || String(e)}）`;
}

class CloudBackend implements Backend {
  readonly kind = 'cloud' as const;
  private h: BackendHandlers | null = null;
  private unsubMeta: Unsubscribe | null = null;
  private unsubDays: Unsubscribe | null = null;

  constructor(
    private db: Firestore,
    private uid: string,
  ) {}

  private metaRef() {
    return doc(this.db, 'users', this.uid, 'meta', 'main');
  }

  private dayRef(date: string) {
    return doc(this.db, 'users', this.uid, 'days', date);
  }

  start(h: BackendHandlers) {
    this.h = h;
    this.unsubMeta = onSnapshot(
      this.metaRef(),
      { includeMetadataChanges: true },
      (snap) => h.meta(snap.exists() ? (snap.data() as Meta) : null, !snap.metadata.fromCache),
      (e) => h.error(firestoreMessage(e)),
    );
  }

  setRange(from: string, to: string) {
    this.unsubDays?.();
    const q = query(collection(this.db, 'users', this.uid, 'days'), where('date', '>=', from), where('date', '<=', to));
    this.unsubDays = onSnapshot(
      q,
      (snap) => {
        const days: Record<string, DayDoc> = {};
        snap.forEach((d) => {
          days[d.id] = d.data() as DayDoc;
        });
        this.h?.days(days);
      },
      (e) => this.h?.error(firestoreMessage(e)),
    );
  }

  patchMeta(p: Patch) {
    setDoc(this.metaRef(), mapDeletes(p, deleteField), { merge: true }).catch((e) => this.h?.error(firestoreMessage(e)));
  }

  patchDay(date: string, p: Patch) {
    setDoc(this.dayRef(date), { ...mapDeletes(p, deleteField), date }, { merge: true }).catch((e) =>
      this.h?.error(firestoreMessage(e)),
    );
  }

  stop() {
    this.unsubMeta?.();
    this.unsubDays?.();
    this.h = null;
  }
}

function toCloudUser(u: User | null): CloudUser | null {
  return u ? { uid: u.uid, email: u.email, name: u.displayName } : null;
}

export function createCloud(config: FirebaseOptions): Cloud {
  const app = initializeApp(config);
  const auth: Auth = getAuth(app);
  const db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
  // 開発用：VITE_FIREBASE_EMULATOR=1 でビルドすると手元のエミュレーターにつなぐ
  if (import.meta.env.VITE_FIREBASE_EMULATOR) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
  return {
    redirectError: getRedirectResult(auth).then(
      () => null,
      (e) => authMessage(e),
    ),
    onUser(cb) {
      onAuthStateChanged(auth, (u) => cb(toCloudUser(u)));
    },
    async signInGoogle() {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      try {
        await signInWithPopup(auth, provider);
      } catch (e) {
        const code = (e as { code?: string }).code;
        if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
          await signInWithRedirect(auth, provider);
          return;
        }
        throw new Error(authMessage(e));
      }
    },
    async signInEmail(email, password, create) {
      try {
        if (create) await createUserWithEmailAndPassword(auth, email, password);
        else await signInWithEmailAndPassword(auth, email, password);
      } catch (e) {
        throw new Error(authMessage(e));
      }
    },
    async resetPassword(email) {
      try {
        await sendPasswordResetEmail(auth, email);
      } catch (e) {
        throw new Error(authMessage(e));
      }
    },
    async signOut() {
      await signOut(auth);
    },
    backend(uid) {
      return new CloudBackend(db, uid);
    },
    async upload(uid, meta, days) {
      await setDoc(doc(db, 'users', uid, 'meta', 'main'), meta);
      const list = Object.values(days);
      for (let i = 0; i < list.length; i += 400) {
        const batch = writeBatch(db);
        for (const d of list.slice(i, i + 400)) batch.set(doc(db, 'users', uid, 'days', d.date), d);
        await batch.commit();
      }
    },
  };
}
