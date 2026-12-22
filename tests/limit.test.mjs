// node --test tests/limit.test.mjs – attempts per IP / e-mail, without the real Blob store.
import assert from "node:assert/strict";
import test from "node:test";

process.env.AUTH_SECRET = "test-secret-test-secret-test-secret-1234";
const { HOUR, MINUTE, ipOf, limited } = await import("../api/_limit.js");

function fakeStore() {
  const paths = [];
  return {
    paths,
    list: async ({ prefix }) => ({ blobs: paths.filter((p) => p.startsWith(prefix)).map((pathname) => ({ pathname })), hasMore: false }),
    put: async (p, _body, opts) => {
      assert.equal(opts.access, "private");
      assert.equal(opts.ttlDays, 1);
      paths.push(p);
    },
  };
}

test("blocks after max attempts, per key, and recovers after the window", async () => {
  const s = fakeStore(), t = 1_800_000_000_000;
  const rule = (ip) => [["login", ip, 3, 15 * MINUTE]];
  for (let i = 0; i < 3; i++) assert.equal(await limited(rule("1.1.1.1"), s, t + i), false);
  assert.equal(await limited(rule("1.1.1.1"), s, t + 5), true);
  assert.equal(await limited(rule("2.2.2.2"), s, t + 5), false);
  assert.equal(await limited(rule("1.1.1.1"), s, t + 16 * MINUTE), false);
});

test("any used-up rule blocks and a blocked attempt is not recorded", async () => {
  const s = fakeStore();
  await limited([["a", "x", 1, HOUR], ["b", "y", 9, HOUR]], s);
  const n = s.paths.length;
  assert.equal(await limited([["a", "x", 1, HOUR], ["b", "y", 9, HOUR]], s), true);
  assert.equal(s.paths.length, n);
});

test("stores no readable IP address or e-mail", async () => {
  const s = fakeStore();
  await limited([["login", "93.184.1.2", 3, HOUR], ["mail", "jano@priklad.sk", 3, HOUR]], s);
  assert.doesNotMatch(s.paths.join(), /93\.184|jano|priklad/);
});

test("a storage failure does not lock visitors out", async () => {
  const s = { list: async () => { throw new Error("down"); } };
  assert.equal(await limited([["login", "x", 1, HOUR]], s), false);
});

test("client address comes from the first forwarded entry", () => {
  assert.equal(ipOf({ headers: { "x-forwarded-for": "5.6.7.8, 10.0.0.1" } }), "5.6.7.8");
});
