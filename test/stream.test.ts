import { test } from "node:test";
import assert from "node:assert/strict";
import { handleStream } from "../src/handler.ts";
import { withRetry } from "../src/retry.ts";
import { textStream, toolStream, overloadedStream } from "./fixtures.ts";

const cases = [
  ["end_turn", "complete"],
  ["stop_sequence", "complete"],
  ["max_tokens", "truncated"],
  ["model_context_window_exceeded", "truncated"],
  ["pause_turn", "continue"],
  ["refusal", "refused"],
  ["something_new", "unknown"],
];

for (const [reason, action] of cases) {
  test(`stop reason ${reason} -> ${action}`, async () => {
    const result = await handleStream(textStream(reason));
    assert.equal(result.action, action);
    assert.equal(result.text, "Hello");
  });
}

test("stop reason tool_use -> run_tools with parsed input", async () => {
  const result = await handleStream(toolStream);
  assert.equal(result.action, "run_tools");
  assert.deepEqual(result.content[0].input, { city: "Ahmedabad" });
});

test("stop_sequence value is returned", async () => {
  const result = await handleStream(textStream("stop_sequence", { stop_sequence: "END" }));
  assert.equal(result.stopSequence, "END");
});

test("cut-off stream throws a retryable error", async () => {
  await assert.rejects(handleStream(textStream("end_turn").slice(0, 4)), { retryable: true });
});

// Mock client: each call takes the next scripted outcome.
function mockClient(...outcomes: any[]) {
  const client = {
    calls: 0,
    async stream() {
      const next = outcomes[Math.min(client.calls++, outcomes.length - 1)];
      if (next instanceof Error) throw next;
      return next;
    },
  };
  return client;
}

const httpError = (status: number, extra: object = {}) =>
  Object.assign(new Error(`HTTP ${status}`), { status, ...extra });

function run(client: ReturnType<typeof mockClient>) {
  const delays: number[] = [];
  const promise = withRetry(async () => handleStream(await client.stream()), {
    sleep: async (ms) => { delays.push(ms); },
    random: () => 1,
  });
  return { promise, delays };
}

test("retries 429 and 529, then succeeds with growing delays", async () => {
  const client = mockClient(httpError(429), httpError(529), textStream("end_turn"));
  const { promise, delays } = run(client);
  assert.equal((await promise).text, "Hello");
  assert.equal(client.calls, 3);
  assert.deepEqual(delays, [500, 1000]);
});

test("retries an error event inside the stream without duplicating text", async () => {
  const client = mockClient(overloadedStream, textStream("end_turn"));
  const { promise } = run(client);
  assert.equal((await promise).text, "Hello");
  assert.equal(client.calls, 2);
});

test("honours retry-after", async () => {
  const { promise, delays } = run(mockClient(httpError(429, { retryAfter: "3" }), textStream("end_turn")));
  await promise;
  assert.deepEqual(delays, [3000]);
});

test("does not retry 400", async () => {
  const client = mockClient(httpError(400));
  await assert.rejects(run(client).promise, { status: 400 });
  assert.equal(client.calls, 1);
});

test("gives up after 3 retries", async () => {
  const client = mockClient(httpError(500));
  const { promise, delays } = run(client);
  await assert.rejects(promise, { status: 500 });
  assert.equal(client.calls, 4);
  assert.deepEqual(delays, [500, 1000, 2000]);
});
