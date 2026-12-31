import { expect, test } from "bun:test";
import { client } from "../src/collector/http";

test("retries when a service is busy, then gives up on a missing page", async () => {
  let calls = 0;
  const busy = client(0, async () => (++calls < 3 ? new Response("", { status: 429 }) : new Response("ok")));
  expect(await busy("https://a.test/")).toBe("ok");
  expect(calls).toBe(3);
  calls = 0;
  const gone = client(0, async () => (calls++, new Response("", { status: 404 })));
  expect(gone("https://a.test/")).rejects.toThrow("404 from a.test");
  await Bun.sleep(5);
  expect(calls).toBe(1);
});

test("the SEC contact goes to the SEC and nobody else", async () => {
  const seen: Record<string, string> = {};
  const get = client(0, async (url, init) => {
    seen[new URL(url).host] = (init.headers as Record<string, string>)["User-Agent"]!;
    return new Response("ok");
  });
  const before = process.env.SEC_USER_AGENT;
  process.env.SEC_USER_AGENT = "named-client";
  try {
    for (const h of ["www.sec.gov", "data.sec.gov", "query1.finance.yahoo.com", "raw.githubusercontent.com", "notsec.gov"]) await get(`https://${h}/`);
  } finally {
    if (before === undefined) delete process.env.SEC_USER_AGENT;
    else process.env.SEC_USER_AGENT = before;
  }
  expect(seen).toEqual({
    "www.sec.gov": "named-client", "data.sec.gov": "named-client",
    "query1.finance.yahoo.com": "pe-tracker/0.1", "raw.githubusercontent.com": "pe-tracker/0.1", "notsec.gov": "pe-tracker/0.1",
  });
});
