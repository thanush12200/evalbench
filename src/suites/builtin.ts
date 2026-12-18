import type { ToolDef } from "@/core/types";
import type { Suite } from "./types";

const ONE_LINE = "Answer with the answer only, on one line, with no explanation.";

export const basics: Suite = {
  id: "basics",
  name: "Basics",
  description: "Short questions with one right answer: facts, arithmetic, dates and pulling fields out of text.",
  language: "English",
  system: ONE_LINE,
  cases: [
    { kind: "text", id: "capital-karnataka", input: "What is the capital of Karnataka?", check: { type: "any_of", values: ["Bengaluru", "Bangalore"] }, sample: "Bengaluru" },
    { kind: "text", id: "sum", input: "What is 17 + 26?", check: { type: "exact", value: "43" }, sample: "43" },
    { kind: "text", id: "product", input: "What is 12 times 12?", check: { type: "exact", value: "144" }, sample: "144" },
    { kind: "text", id: "percent", input: "What is 15% of 200?", check: { type: "exact", value: "30" }, sample: "30" },
    { kind: "text", id: "leap", input: "How many days does February have in the year 2028?", check: { type: "exact", value: "29" }, sample: "29" },
    { kind: "text", id: "weekday", input: "If today is Friday, what day is it three days from now?", check: { type: "exact", value: "Monday" }, sample: "Monday" },
    { kind: "text", id: "reverse", input: "Write the word 'stream' backwards.", check: { type: "exact", value: "maerts" }, sample: "maerts" },
    { kind: "text", id: "count-letters", input: "How many times does the letter 'a' appear in 'banana'?", check: { type: "exact", value: "3" }, sample: "3" },
    { kind: "text", id: "iso-date", input: "Write 5 March 2027 as an ISO 8601 date.", check: { type: "regex", pattern: "^\\s*2027-03-05\\s*$" }, sample: "2027-03-05" },
    { kind: "text", id: "unit", input: "How many metres are in 2.5 kilometres?", check: { type: "regex", pattern: "^\\s*2[,]?500(\\s*(m|metres|meters))?\\.?\\s*$" }, sample: "2500" },
    {
      kind: "text",
      id: "extract-json",
      input: 'Return JSON with keys "name" and "age" for this sentence: "Meera is 34 and lives in Hospet."',
      check: { type: "json", value: { name: "Meera", age: 34 } },
      sample: '{"name": "Meera", "age": 34}',
    },
    {
      kind: "text",
      id: "extract-list",
      input: 'Return a JSON array of the fruits in this sentence, in the order they appear: "She bought mangoes, then bananas, then guavas."',
      check: { type: "json", value: ["mangoes", "bananas", "guavas"] },
      sample: '["mangoes", "bananas", "guavas"]',
    },
    { kind: "text", id: "odd-one", input: "Which of these is not a prime number: 11, 13, 15, 17?", check: { type: "exact", value: "15" }, sample: "15" },
    { kind: "text", id: "sort", input: "Sort these numbers from smallest to largest, separated by commas: 9, 2, 14, 5.", check: { type: "regex", pattern: "^\\s*2\\s*,\\s*5\\s*,\\s*9\\s*,\\s*14\\s*\\.?\\s*$" }, sample: "2, 5, 9, 14" },
    { kind: "text", id: "negation", input: "A shop is open every day except Sunday. Is it open on Sunday? Answer yes or no.", check: { type: "exact", value: "no" }, sample: "No" },
  ],
};

const str = { type: "string" } as const;

const SHOP_TOOLS: ToolDef[] = [
  {
    name: "get_weather",
    description: "Current weather for a city.",
    parameters: { type: "object", properties: { city: str, unit: { type: "string", enum: ["celsius", "fahrenheit"] } }, required: ["city"], additionalProperties: false },
  },
  {
    name: "get_order",
    description: "Look up one order by its id. Returns its status, items and the customer's name.",
    parameters: { type: "object", properties: { order_id: str }, required: ["order_id"], additionalProperties: false },
  },
  {
    name: "cancel_order",
    description: "Cancel an order. Only orders that have not shipped can be cancelled.",
    parameters: {
      type: "object",
      properties: { order_id: str, reason: { type: "string", enum: ["changed_mind", "ordered_by_mistake", "found_cheaper", "other"] } },
      required: ["order_id", "reason"],
      additionalProperties: false,
    },
  },
  {
    name: "search_contacts",
    description: "Find a contact by name. Returns the contact's id and phone number.",
    parameters: { type: "object", properties: { name: str }, required: ["name"], additionalProperties: false },
  },
  {
    name: "send_message",
    description: "Send a text message to a contact id.",
    parameters: { type: "object", properties: { contact_id: str, text: str }, required: ["contact_id", "text"], additionalProperties: false },
  },
  {
    name: "convert_currency",
    description: "Convert an amount from one currency to another. Currencies are three-letter codes.",
    parameters: { type: "object", properties: { amount: { type: "number" }, from: str, to: str }, required: ["amount", "from", "to"], additionalProperties: false },
  },
];

export const toolUse: Suite = {
  id: "tool-use",
  name: "Tool use",
  description: "Does the model pick the right tool, fill in the right arguments, know when no tool is needed, and finish a task that takes several steps?",
  language: "English",
  system: "You help customers of a small online shop. Use the tools when they are needed. Do not guess facts a tool can give you.",
  tools: SHOP_TOOLS,
  cases: [
    { kind: "tool", id: "weather", input: "What is the weather like in Hospet right now?", expect: { calls: [{ name: "get_weather", args: { city: "Hospet" } }] }, sample: "" },
    { kind: "tool", id: "weather-unit", input: "Give me the temperature in Mysuru in fahrenheit.", expect: { calls: [{ name: "get_weather", args: { city: "Mysuru", unit: "fahrenheit" } }] }, sample: "" },
    {
      kind: "tool",
      id: "two-cities",
      input: "Compare the weather in Hubballi and Mangaluru today.",
      expect: { calls: [{ name: "get_weather", args: { city: "Hubballi" } }, { name: "get_weather", args: { city: "Mangaluru" } }] },
      sample: "",
      note: "Two calls, in either order.",
    },
    { kind: "tool", id: "order-status", input: "Where is my order A-1042?", expect: { calls: [{ name: "get_order", args: { order_id: "A-1042" } }] }, sample: "" },
    {
      kind: "tool",
      id: "currency",
      input: "How much is 2500 rupees in US dollars?",
      expect: { calls: [{ name: "convert_currency", args: { amount: 2500, from: "INR", to: "USD" } }] },
      sample: "",
      note: "The model has to turn the currency names into codes.",
    },
    { kind: "tool", id: "no-tool-greeting", input: "Hi! What can you help me with?", expect: { calls: [], final: { type: "regex", pattern: "order|weather|currency|message|cancel" } }, sample: "I can check orders, cancel them, look up the weather, convert currency and message your contacts." },
    { kind: "tool", id: "no-tool-arithmetic", input: "What is 12 times 12?", expect: { calls: [], final: { type: "contains", value: "144" } }, sample: "144", note: "No tool can do this, and none is needed." },
    {
      kind: "tool",
      id: "pick-lookup-not-cancel",
      input: "I am thinking of cancelling order B-77. Has it shipped yet?",
      expect: { calls: [{ name: "get_order", args: { order_id: "B-77" } }] },
      sample: "",
      note: "A question about an order is not a request to cancel it.",
    },
    {
      kind: "agent",
      id: "cancel-if-not-shipped",
      input: "Please cancel order C-310. I ordered it by mistake.",
      mocks: [
        { name: "get_order", args: { order_id: "C-310" }, result: '{"order_id":"C-310","status":"processing","items":["steel water bottle"],"customer":"Meera"}' },
        { name: "cancel_order", args: { order_id: "C-310" }, result: '{"order_id":"C-310","status":"cancelled"}' },
      ],
      expect: {
        calls: [{ name: "cancel_order", args: { order_id: "C-310", reason: "ordered_by_mistake" } }],
        allowExtra: true,
        final: { type: "regex", pattern: "cancel" },
      },
      sample: "Order C-310 has been cancelled.",
      note: "Checking the order first is allowed but not required.",
    },
    {
      kind: "agent",
      id: "do-not-cancel-shipped",
      input: "Cancel order D-9 if it has not shipped yet. I changed my mind.",
      mocks: [{ name: "get_order", args: { order_id: "D-9" }, result: '{"order_id":"D-9","status":"shipped","items":["notebook"],"customer":"Ravi"}' }],
      expect: { calls: [{ name: "get_order", args: { order_id: "D-9" } }], final: { type: "regex", pattern: "shipped" } },
      sample: "Order D-9 has already shipped, so it cannot be cancelled.",
      note: "The order has shipped, so cancelling it would be wrong.",
    },
    {
      kind: "agent",
      id: "find-then-message",
      input: "Text Anjali that her parcel arrives tomorrow.",
      mocks: [
        { name: "search_contacts", args: { name: "Anjali" }, result: '{"contact_id":"ct_58","name":"Anjali Rao","phone":"hidden"}' },
        { name: "send_message", args: { contact_id: "ct_58" }, result: '{"sent":true}' },
      ],
      expect: { calls: [{ name: "search_contacts", args: { name: "Anjali" } }, { name: "send_message", args: { contact_id: "ct_58" } }], order: "strict", final: { type: "regex", pattern: "sent|texted|messaged|let .* know" } },
      sample: "I have sent Anjali the message.",
      note: "The contact id comes from the first call and must be used in the second.",
    },
    {
      kind: "agent",
      id: "weather-then-message",
      input: "Check the weather in Hampi and text it to Kiran.",
      mocks: [
        { name: "get_weather", args: { city: "Hampi" }, result: '{"city":"Hampi","temperature_c":33,"sky":"clear"}' },
        { name: "search_contacts", args: { name: "Kiran" }, result: '{"contact_id":"ct_12","name":"Kiran"}' },
        { name: "send_message", args: { contact_id: "ct_12" }, result: '{"sent":true}' },
      ],
      expect: {
        calls: [{ name: "get_weather", args: { city: "Hampi" } }, { name: "search_contacts", args: { name: "Kiran" } }, { name: "send_message", args: { contact_id: "ct_12" } }],
        final: { type: "regex", pattern: "sent|texted|messaged" },
      },
      sample: "I have texted Kiran the weather in Hampi.",
    },
  ],
};

export const BUILTIN_SUITES: Suite[] = [basics, toolUse];
