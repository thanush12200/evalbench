# Evals Side by Side

Run one test set across several language models and see which is better, what it costs,
and whether the gap is real.

- Answers stream in side by side, one column per model.
- Every score comes with a 95% interval, and models are compared case by case, so the page
  says "no clear difference" when the gap could be chance.
- Bring your own API key for Anthropic, OpenAI, OpenRouter, Groq or Gemini. The key is kept
  in the browser tab and sent only to that provider.
- Three scripted demo models let you try it with no key. They are stand-ins, not real models.

## Run it

    npm install
    npm run dev      # http://localhost:3000
    npm test         # unit tests
    npm run build && npm run e2e   # browser tests against the built site, desktop and phone size
    npm run build    # static site in out/

## Test-set format

```json
{
  "name": "My test set",
  "system": "Answer in one word.",
  "cases": [
    { "input": "What colour is the sky on a clear day?", "check": { "type": "exact", "value": "blue" } }
  ]
}
```

Check types: `exact`, `contains`, `any_of`, `regex`, `json`. CSV with `input` and `expected`
columns also works.

### Tool and agent cases

A test set can define tools and check how a model uses them. A `tool` case checks one
turn. An `agent` case runs several turns: each call the model makes is answered from
`mocks`, and the case passes when the calls and the final answer are both right.

```json
{
  "tools": [
    { "name": "get_order", "description": "Look up an order.",
      "parameters": { "type": "object", "properties": { "order_id": { "type": "string" } }, "required": ["order_id"] } }
  ],
  "cases": [
    { "kind": "tool", "input": "Where is order A-1042?",
      "expect": { "calls": [{ "name": "get_order", "args": { "order_id": "A-1042" } }] } },
    { "kind": "tool", "input": "Hello!", "expect": { "calls": [] } },
    { "kind": "agent", "input": "Has order D-9 shipped?",
      "mocks": [{ "name": "get_order", "args": { "order_id": "D-9" }, "result": "{\"status\":\"shipped\"}" }],
      "expect": { "calls": [{ "name": "get_order" }], "final": { "type": "contains", "value": "shipped" } } }
  ]
}
```

Expected arguments are partial: only the fields you give are checked. Every call is also
checked against the tool's own schema. `"order": "strict"` requires the calls in the order
given, `"allowExtra": true` permits calls beyond the expected ones, and an empty `calls`
list means the right answer is to call no tool. Add `"final"` to `expect` on any tool or
agent case to check the text of the answer as well, so a useless reply does not pass.

## Layout

| Folder | What it holds |
|---|---|
| `src/providers` | One interface over each model provider, plus the demo models |
| `src/suites` | The test-set format, the built-in sets and the parsers |
| `src/scorers` | The checks that decide pass or fail, for answers and for tool calls |
| `src/stats` | Wilson intervals and the exact McNemar test |
| `src/runner` | Runs cases across models and summarises the result |
| `src/ui` | The page |

## Status

Working: text cases, the side-by-side grid, scores with intervals and a correction for
comparing many models, cost and speed, retries on rate limits, a check before spending,
run history in the browser, retry of failed cases, export. Tool-call and several-step agent
cases with mocked tool results.

Planned: recorded real runs on the front page, a judge model
with a human-anchored audit, Kannada, Hindi and code-mixed test sets, models that run in
the browser.

### Providers

| Provider | Called from a browser with a real key |
|---|---|
| Anthropic | not yet verified |
| OpenAI | not yet verified |
| OpenRouter | not yet verified |
| Groq | not yet verified |
| Google Gemini | not yet verified |

The provider code is covered by tests against simulated responses. A row changes to
"works" or "blocked" once it has been tried with a real key.

### What the score does and does not cover

Each case is run once. The interval reflects how many cases there are, not how much a
model's answers vary from one run to the next.

The interface components under `src/components` come from the Magic UI portfolio template
(MIT). See `LICENSE`.
