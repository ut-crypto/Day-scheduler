/**
 * 管理者ページに入れるアカウント（Firebase の Authentication → ユーザー にある「ユーザー UID」）。
 * 画面に「管理」タブを出すかどうかの判定に使う。実際に全員のデータを読み書きできるかは
 * firestore.rules で同じ UID を指定して決めているので、変える時は両方とも変える。
 */
export const ADMIN_UID = '9mGW2pMBTccC8DwuXp5GFnEi51u1';
