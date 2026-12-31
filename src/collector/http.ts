const RETRIES = 4;
const TIMEOUT = 60_000;

const ANONYMOUS = "pe-tracker/0.1";

/** The SEC asks for a contact, which SEC_USER_AGENT can hold. Only the SEC ever gets it. */
const agent = (url: string) => (/(^|\.)sec\.gov$/.test(new URL(url).hostname) && process.env.SEC_USER_AGENT) || ANONYMOUS;

/** Spaces out requests to one service, and waits longer each time it says no. */
export function client(gapMs: number, fetcher: (url: string, init: RequestInit) => Promise<Response> = fetch) {
  let next = 0;
  return async function get(url: string): Promise<string> {
    for (let attempt = 0; ; attempt++) {
      const at = Math.max(Date.now(), next);
      next = at + gapMs;
      await Bun.sleep(at - Date.now());
      let problem: string;
      try {
        const res = await fetcher(url, { headers: { "User-Agent": agent(url) }, signal: AbortSignal.timeout(TIMEOUT) });
        if (res.ok) return await res.text();
        problem = `${res.status} from ${new URL(url).host}`;
        if (res.status === 429 || res.status === 503) next = Math.max(next, Date.now() + gapMs * 40 * 2 ** attempt);
        else if (res.status < 500) throw new Error(problem, { cause: "final" });
      } catch (e) {
        if (e instanceof Error && e.cause === "final") throw e;
        problem = e instanceof Error ? e.message : String(e);
      }
      if (attempt >= RETRIES) throw new Error(problem);
      await Bun.sleep(gapMs * 4 * 2 ** attempt);
    }
  };
}
