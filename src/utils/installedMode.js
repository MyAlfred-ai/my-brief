/**
 * L'appli tourne-t-elle « installée » ? App native (une WebView Capacitor ne
 * matche pas `display-mode: standalone`), PWA ajoutée à l'écran d'accueil,
 * Safari iOS en plein écran, ou lancée par un raccourci Android.
 *
 * Sorti d'App.svelte (plafonné) : la décision est pure, App n'en garde que
 * l'effet (`isPWA`) et le journal.
 * @param {boolean} isNative
 * @param {Window} [win]
 */
export function isInstalledMode(isNative, win = window) {
  return (
    !!isNative ||
    !!win.matchMedia?.('(display-mode: standalone)').matches ||
    win.navigator?.standalone === true ||
    String(win.document?.referrer || '').includes('android-app://')
  );
}
