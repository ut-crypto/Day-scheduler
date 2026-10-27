/**
 * ボタンを押した手応え。押した瞬間に pressing を付け、離したら外す。
 * 短いタップでも見えるように最低 120ms は付けたままにする
 * （ブラウザの :active だけだと、iPhone では一瞬すぎたり出なかったりする）。
 */
const MIN_MS = 120;

export function installPressFeedback() {
  let current: HTMLElement | null = null;
  let downAt = 0;

  const release = () => {
    const el = current;
    if (!el) return;
    current = null;
    const wait = Math.max(0, MIN_MS - (performance.now() - downAt));
    window.setTimeout(() => el.classList.remove('pressing'), wait);
  };

  document.addEventListener(
    'pointerdown',
    (e) => {
      const el = (e.target as Element | null)?.closest?.('button:not(:disabled)') as HTMLElement | null;
      if (!el) return;
      current = el;
      downAt = performance.now();
      el.classList.add('pressing');
    },
    { passive: true },
  );
  document.addEventListener('pointerup', release, { passive: true });
  document.addEventListener('pointercancel', release, { passive: true });
}
