/** 検索の重みを分けるため、URL をホストとそれ以降 (パス + search + hash) に分ける。 */
export function splitUrl(url: string): { host: string; path: string } {
  try {
    const u = new URL(url);
    return { host: u.hostname, path: u.pathname + u.search + u.hash };
  } catch {
    return { host: "", path: url };
  }
}
