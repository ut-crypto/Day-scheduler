import type { FirebaseOptions } from 'firebase/app';

/**
 * Firebase コンソールの「プロジェクトの設定 → マイアプリ → SDK の設定と構成」に
 * 表示される firebaseConfig をここに貼り付けると、ログインと同期が有効になる。
 * （この値は公開されても問題ない種類のもの。データはセキュリティルールで守る）
 *
 * null のままだと、データはこの端末のブラウザ内だけに保存される。
 */
export const firebaseConfig: FirebaseOptions | null = null;
