/** Query params that mean "this link is about something on the map" */
const MAP_PARAMS = ["pin", "route", "view", "panel", "book", "at", "lat", "auth", "mine", "code", "error", "error_description"];

/** Should "/" skip the landing page for this URL? (deep links, and returns from Google / e-mail sign-in links) */
export function wantsMap(search: string, hash: string): boolean {
  const p = new URLSearchParams(search);
  return MAP_PARAMS.some((k) => p.has(k)) || /(access_token|refresh_token|type=recovery|error=)/.test(hash);
}

/** Runs before first paint on "/": marks <html> when the map is coming, so the landing page is not flashed */
export const HOME_GATE_SCRIPT = `try{var p=new URLSearchParams(location.search),m=${JSON.stringify(MAP_PARAMS)}.some(function(k){return p.has(k)})||/(access_token|refresh_token|type=recovery|error=)/.test(location.hash);if(!m)for(var i=0;i<localStorage.length;i++)if(/^sb-.*-auth-token/.test(localStorage.key(i))){m=true;break}if(m)document.documentElement.dataset.home="map"}catch(e){}`;
