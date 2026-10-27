import type { FirebaseOptions } from 'firebase/app';

/**
 * Firebase コンソールの「プロジェクトの設定 → マイアプリ → SDK の設定と構成」に
 * 表示される firebaseConfig をここに貼り付けると、ログインと同期が有効になる。
 * （この値は公開されても問題ない種類のもの。データはセキュリティルールで守る）
 *
 * null のままだと、データはこの端末のブラウザ内だけに保存される。
 */
export const firebaseConfig: FirebaseOptions | null = {
  apiKey: 'AIzaSyB50Aszpba7-6WBA7p8NzSyvyHW1vPHkM4',
  authDomain: 'day-scheduler-59cd1.firebaseapp.com',
  projectId: 'day-scheduler-59cd1',
  storageBucket: 'day-scheduler-59cd1.firebasestorage.app',
  messagingSenderId: '553861850324',
  appId: '1:553861850324:web:73c45c96aec698964c8741',
  measurementId: 'G-86LM5RVYWY',
};
