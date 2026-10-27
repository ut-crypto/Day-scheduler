// Firebase を使う部分。設定がある時だけ読み込まれる（動的 import）。
import { getAnalytics, isSupported, logEvent, setUserId, setUserProperties } from 'firebase/analytics';
import type { Analytics } from 'firebase/analytics';
import { initializeApp } from 'firebase/app';
import type { FirebaseOptions } from 'firebase/app';
import {
  GoogleAuthProvider,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAdditionalUserInfo,
  getAuth,
  getRedirectResult,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import type { Auth, User, UserCredential } from 'firebase/auth';
import {
  collection,
  connectFirestoreEmulator,
  deleteField,
  doc,
  getDoc,
  getDocs,
  getDocsFromServer,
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
import { APP_VERSION } from './update.ts';
import type { Patch } from './patch.ts';

export interface CloudUser {
  uid: string;
  email: string | null;
  name: string | null;
}

/** 管理者ページの一覧用。ログインした時に users/{uid} に保存する */
export interface Profile {
  uid: string;
  email: string | null;
  name: string | null;
  provider: 'google' | 'email';
  createdAt: string | null;
  lastSeen: number;
  version: string;
}

export interface UserData {
  profile: Profile | null;
  meta: Meta | null;
  days: DayDoc[];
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
  /** Google アナリティクスに操作を記録する（予定名やメモなどの中身は送らない） */
  track(name: string, params?: Record<string, string | number>): void;
  // 以下は管理者だけが使える（他の人が呼んでも Firestore のルールで拒否される）
  /** 一覧を見張る。端末の控えがあればすぐ返し、サーバーの最新が来たら fromServer=true で返し直す */
  watchProfiles(cb: (list: Profile[], fromServer: boolean) => void, onError: (e: unknown) => void): () => void;
  /** サーバーに問い合わせて一覧を取り直す */
  refreshProfiles(): Promise<Profile[]>;
  exportUser(uid: string): Promise<UserData>;
  deleteUserData(uid: string): Promise<number>;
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

/**
 * Google アナリティクス。準備ができるまでの記録は待たせておく。
 * 規約上メールアドレスは送れないので、アカウントは Firebase のユーザー ID で識別する
 * （Firebase の Authentication → ユーザー の一覧でメールアドレスと照らし合わせられる）。
 */
function createTracker(config: FirebaseOptions, app: ReturnType<typeof initializeApp>) {
  let analytics: Analytics | null = null;
  const queue: ((a: Analytics) => void)[] = [];
  const run = (f: (a: Analytics) => void) => {
    if (analytics) f(analytics);
    else queue.push(f);
  };
  if (config.measurementId) {
    isSupported()
      .then((ok) => {
        if (!ok) return;
        analytics = getAnalytics(app);
        const standalone =
          window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
        setUserProperties(analytics, { app_mode: standalone ? 'home_screen' : 'browser' });
        queue.splice(0).forEach((f) => f(analytics!));
      })
      .catch(() => {});
  }
  return {
    event(name: string, params?: Record<string, string | number>) {
      run((a) => logEvent(a, name, params));
    },
    user(u: User | null) {
      run((a) => {
        setUserId(a, u?.uid ?? null);
        setUserProperties(a, {
          signed_in: u ? 'yes' : 'no',
          login_method: u ? (u.providerData[0]?.providerId === 'google.com' ? 'google' : 'email') : 'none',
        });
      });
    },
  };
}

export function createCloud(config: FirebaseOptions): Cloud {
  const app = initializeApp(config);
  const auth: Auth = getAuth(app);
  const db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
  const tracker = createTracker(config, app);
  const logged = (cred: UserCredential | null, method: 'google' | 'email') => {
    if (!cred) return;
    tracker.event(getAdditionalUserInfo(cred)?.isNewUser ? 'sign_up' : 'login', { method });
  };
  // 開発用：VITE_FIREBASE_EMULATOR=1 でビルドすると手元のエミュレーターにつなぐ
  if (import.meta.env.VITE_FIREBASE_EMULATOR) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
  return {
    redirectError: getRedirectResult(auth).then(
      (cred) => {
        logged(cred, 'google');
        return null;
      },
      (e) => authMessage(e),
    ),
    track: tracker.event,
    onUser(cb) {
      const saved = new Set<string>();
      onAuthStateChanged(auth, (u) => {
        tracker.user(u);
        if (u && !saved.has(u.uid)) {
          saved.add(u.uid);
          const profile: Profile = {
            uid: u.uid,
            email: u.email,
            name: u.displayName,
            provider: u.providerData[0]?.providerId === 'google.com' ? 'google' : 'email',
            createdAt: u.metadata.creationTime ?? null,
            lastSeen: Date.now(),
            version: APP_VERSION,
          };
          setDoc(doc(db, 'users', u.uid), profile, { merge: true }).catch(() => {
            /* 一覧用なので、失敗しても使うのには困らない */
          });
        }
        cb(toCloudUser(u));
      });
    },
    async signInGoogle() {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      try {
        logged(await signInWithPopup(auth, provider), 'google');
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
        if (create) logged(await createUserWithEmailAndPassword(auth, email, password), 'email');
        else logged(await signInWithEmailAndPassword(auth, email, password), 'email');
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
    watchProfiles(cb, onError) {
      return onSnapshot(
        collection(db, 'users'),
        { includeMetadataChanges: true },
        (snap) => cb(snap.docs.map((d) => ({ ...(d.data() as Profile), uid: d.id })), !snap.metadata.fromCache),
        onError,
      );
    },
    async refreshProfiles() {
      const snap = await getDocsFromServer(collection(db, 'users'));
      return snap.docs.map((d) => ({ ...(d.data() as Profile), uid: d.id }));
    },
    async exportUser(uid) {
      const [profile, meta, days] = await Promise.all([
        getDoc(doc(db, 'users', uid)),
        getDoc(doc(db, 'users', uid, 'meta', 'main')),
        getDocs(collection(db, 'users', uid, 'days')),
      ]);
      return {
        profile: profile.exists() ? (profile.data() as Profile) : null,
        meta: meta.exists() ? (meta.data() as Meta) : null,
        days: days.docs.map((d) => d.data() as DayDoc),
      };
    },
    async deleteUserData(uid) {
      const days = await getDocs(collection(db, 'users', uid, 'days'));
      const refs = [...days.docs.map((d) => d.ref), doc(db, 'users', uid, 'meta', 'main'), doc(db, 'users', uid)];
      for (let i = 0; i < refs.length; i += 400) {
        const batch = writeBatch(db);
        for (const r of refs.slice(i, i + 400)) batch.delete(r);
        await batch.commit();
      }
      return days.size;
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
