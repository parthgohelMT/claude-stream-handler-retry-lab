# Claude stream handler lab

Processes recorded Messages API stream events, handles every stop reason, and retries with exponential backoff.
Uses a mock client: no API key, no network calls. Sample events are hand-written, not captured from the live API.

## Run
Needs Node 22.6 or newer. No packages to install.

    npm test

## Stop reasons
| stop_reason | action |
|---|---|
| end_turn, stop_sequence | complete |
| max_tokens, model_context_window_exceeded | truncated |
| tool_use | run_tools |
| pause_turn | continue |
| refusal | refused |
| anything else | unknown |

The handler reports the next action. It does not run tools or send continuation requests.

## Retry
Retries 408, 409, 429, 5xx, common network errors, cut-off streams and retryable stream error events.
Up to 3 retries, exponential backoff with jitter, `retry-after` respected.
