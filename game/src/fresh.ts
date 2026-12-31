/** A small note when there is a newer version of the game. It never refreshes the page by itself. */
import { $, button, make } from './dom';

export async function watchVersion() {
  const ask = async () => { try { const r = await fetch('/version'); return r.ok ? await r.json() as { version: number; latest: number } : null; } catch { return null; } };
  // This page already has everything up to now, also what the server hasn't announced yet.
  const mine = (await ask())?.latest; if (!mine) return; let hidden = 0;
  setInterval(async () => {
    if (document.hidden) return; const now = await ask(), box = $('#fresh'); if (!now || now.version <= mine || now.version === hidden || !box.hidden) return;
    box.replaceChildren(make('span', {}, 'New version ready. Refresh when you like: you come back right here.'), button('Refresh', () => location.reload()), button('Later', () => { hidden = now.version; box.hidden = true; })); box.hidden = false;
  }, 8000);
}
