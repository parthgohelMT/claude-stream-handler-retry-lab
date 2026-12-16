// Turns a list of Messages API stream events into one result.
export type StreamEvent = { type: string; [key: string]: any };

export type Action =
  | "complete"      // use the reply
  | "truncated"     // reply was cut off
  | "run_tools"     // run the tool, send back tool_result
  | "continue"      // send the assistant content back
  | "refused"       // read stop_details, consider a fallback model
  | "unknown";      // new stop reason: do not treat as success

export type Block = { type: string; [key: string]: any };

export type Result = {
  action: Action;
  stopReason: string;
  stopSequence: string | null;
  stopDetails: unknown;
  text: string;
  content: Block[];
};

export class StreamError extends Error {
  retryable: boolean;
  constructor(message: string, retryable: boolean) {
    super(message);
    this.name = "StreamError";
    this.retryable = retryable;
  }
}

const ACTIONS: Record<string, Action> = {
  end_turn: "complete",
  stop_sequence: "complete",
  max_tokens: "truncated",
  model_context_window_exceeded: "truncated",
  tool_use: "run_tools",
  pause_turn: "continue",
  refusal: "refused",
};

export async function handleStream(
  events: Iterable<StreamEvent> | AsyncIterable<StreamEvent>,
): Promise<Result> {
  const content: Block[] = [];
  const toolJson: Record<number, string> = {};
  let stopReason: string | null = null;
  let stopSequence: string | null = null;
  let stopDetails: unknown = null;
  let finished = false;

  for await (const event of events) {
    switch (event.type) {
      case "content_block_start":
        content[event.index] = { ...event.content_block };
        break;
      case "content_block_delta": {
        const block = content[event.index];
        const delta = event.delta;
        if (delta.type === "text_delta") block.text += delta.text;
        if (delta.type === "thinking_delta") block.thinking += delta.thinking;
        if (delta.type === "signature_delta") block.signature = delta.signature;
        // Tool input arrives as pieces of a JSON string: collect, parse later.
        if (delta.type === "input_json_delta") {
          toolJson[event.index] = (toolJson[event.index] ?? "") + delta.partial_json;
        }
        break;
      }
      case "content_block_stop": {
        const json = toolJson[event.index];
        if (json) {
          try {
            content[event.index].input = JSON.parse(json);
          } catch {
            // Happens when max_tokens cuts a tool call in half.
            content[event.index].incomplete = true;
          }
        }
        break;
      }
      case "message_delta":
        stopReason = event.delta.stop_reason ?? stopReason;
        stopSequence = event.delta.stop_sequence ?? stopSequence;
        stopDetails = event.delta.stop_details ?? stopDetails;
        break;
      case "message_stop":
        finished = true;
        break;
      case "error": {
        const type = event.error?.type ?? "unknown_error";
        const retryable = ["overloaded_error", "api_error", "rate_limit_error", "timeout_error"];
        throw new StreamError(`${type}: ${event.error?.message ?? ""}`, retryable.includes(type));
      }
      // message_start, ping and future event types need no action.
    }
  }

  if (!finished || stopReason === null) {
    throw new StreamError("stream ended before completion", true);
  }

  return {
    action: Object.hasOwn(ACTIONS, stopReason) ? ACTIONS[stopReason] : "unknown",
    stopReason,
    stopSequence,
    stopDetails,
    text: content.filter((b) => b?.type === "text").map((b) => b.text).join(""),
    content,
  };
}
