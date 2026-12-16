// Sample events written by hand to follow the documented stream shape.
import type { StreamEvent } from "../src/handler.ts";

export const textStream = (stopReason: string, extra: object = {}): StreamEvent[] => [
  { type: "message_start", message: { stop_reason: null } },
  { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
  { type: "ping" },
  { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Hel" } },
  { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "lo" } },
  { type: "content_block_stop", index: 0 },
  { type: "message_delta", delta: { stop_reason: stopReason, ...extra } },
  { type: "message_stop" },
];

export const toolStream: StreamEvent[] = [
  { type: "message_start", message: { stop_reason: null } },
  { type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "toolu_1", name: "get_weather", input: {} } },
  { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: '{"city":"Ahm' } },
  { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: 'edabad"}' } },
  { type: "content_block_stop", index: 0 },
  { type: "message_delta", delta: { stop_reason: "tool_use" } },
  { type: "message_stop" },
];

export const overloadedStream: StreamEvent[] = [
  { type: "message_start", message: { stop_reason: null } },
  { type: "error", error: { type: "overloaded_error", message: "Overloaded" } },
];
