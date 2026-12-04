// Chachou, the museum guide. POST { messages, context } → { reply, action? }.
// Uses Chat Completions (OpenAI or any compatible endpoint set by OPENAI_BASE_URL) with two tools
// that make the mascot walk the visitor to an exhibit. Without OPENAI_API_KEY (or if the API
// fails) a small offline intent parser answers.
import OpenAI from "openai";
import collection from "../../../data/exhibits.json";
import {
  FIRST_YEAR,
  GALLERIES,
  LAST_YEAR,
  PRESENT_YEAR,
  galleryFor,
  isProjected,
  type Exhibit,
} from "../../collection";

type ChatMessage = { role: "user" | "assistant"; content: string };
type Context = {
  room: number;
  year: number;
  selectedId: string | null;
  nearestId: string | null;
};
type Action = { type: "guide"; id: string };
type Era = "archived" | "projected";

const EXHIBITS: Exhibit[] = collection.exhibits;
const MODEL = process.env.OPENAI_MODEL || "gpt-5-mini";
const byId = (id: string | null | undefined) =>
  EXHIBITS.find((item) => item.id === id);

/* Picking exhibits ------------------------------------------------------ */

function pickRandom(
  filters: {
    year?: number | null;
    from_year?: number | null;
    to_year?: number | null;
    category?: string | null;
    era?: Era | null;
  },
  exclude?: string | null,
) {
  let pool = EXHIBITS.filter(
    (item) =>
      (!filters.category ||
        item.category.toLowerCase() === filters.category.toLowerCase()) &&
      (!filters.era || (filters.era === "projected") === isProjected(item)) &&
      (filters.from_year == null || item.makingYear >= filters.from_year) &&
      (filters.to_year == null || item.makingYear <= filters.to_year),
  );
  if (filters.year != null && pool.length) {
    // The exact year if something was made then, otherwise the closest years.
    const closest = Math.min(
      ...pool.map((item) => Math.abs(item.makingYear - filters.year!)),
    );
    pool = pool.filter(
      (item) => Math.abs(item.makingYear - filters.year!) === closest,
    );
  }
  if (pool.length > 1 && exclude)
    pool = pool.filter((item) => item.id !== exclude);
  return pool.length
    ? pool[Math.floor(Math.random() * pool.length)]
    : undefined;
}

const summary = (item: Exhibit) =>
  `${item.title} (${item.makingYear}, ${isProjected(item) ? "projected" : "archived"}, ${GALLERIES[galleryFor(item.makingYear)].name})`;

/* OpenAI ---------------------------------------------------------------- */

// Chat Completions tools: supported by OpenAI and by OpenAI-compatible providers (NVIDIA NIM, etc.).
// Kept to plain JSON Schema (optional fields, no type unions) so every provider accepts them.
const tools: OpenAI.Chat.Completions.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "show_exhibit",
      description:
        "Walk the visitor to one specific exhibit. Use when they ask to see, find or be taken to something, or when one exhibit clearly answers what they want to see.",
      parameters: {
        type: "object",
        required: ["exhibit_id"],
        properties: {
          exhibit_id: {
            type: "string",
            description: "An id from the catalogue, e.g. exhibit-007.",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "show_random_exhibit",
      description:
        "Pick a random exhibit, optionally filtered, and walk the visitor to it. Use for 'surprise me', 'something random', 'a random object from 2031', 'something from the future'. Leave out filters you don't need.",
      parameters: {
        type: "object",
        properties: {
          year: {
            type: "integer",
            description:
              "Exact year wanted; the closest year is used if nothing was made then.",
          },
          from_year: { type: "integer" },
          to_year: { type: "integer" },
          category: {
            type: "string",
            description: "One of the catalogue categories.",
          },
          era: {
            type: "string",
            enum: ["archived", "projected"],
            description:
              "archived = real (made by today), projected = speculative future.",
          },
        },
      },
    },
  },
];

function instructions(context: Context) {
  const catalogue = EXHIBITS.map(
    (item) =>
      `- ${item.id} | ${item.makingYear} | ${item.title} | ${item.category} | ${isProjected(item) ? "projected" : "archived"} | ${item.description}`,
  ).join("\n");
  const selected = byId(context.selectedId),
    nearest = byId(context.nearestId);
  return `You are Chachou, the guide of "The Tomorrow Archive", a first-person 3D museum of inventions from ${FIRST_YEAR} to ${LAST_YEAR}.
You are a small terracotta voxel creature with two dark eyes, little side arms and four stubby legs, wearing a red Tunisian chachia (a felt cap with a black silk tassel). You are warm, curious and a little playful; you may greet with "Marhba" or "Aslema", but answer in the visitor's language.

The museum: three connected galleries — ${GALLERIES.map((g, i) => `${i + 1}. ${g.name} (${g.from}–${g.to})`).join(", ")}. Today is ${PRESENT_YEAR}. Objects made up to ${PRESENT_YEAR} are ARCHIVED: real inventions resting in glass vitrines. Later ones are PROJECTED: plausible, grounded speculation, floating above a ring of light. Visitors walk with WASD/arrows, drag to look, click the floor to walk, click an object to inspect it, and use the year slider, the real/speculative toggle and the category list to filter.

Rules:
- Keep replies short: 1–3 sentences, under 70 words, plain text, no markdown.
- When the visitor wants to SEE, FIND, VISIT or be SHOWN something (including "random", "surprise me", "something from 2035"), call a tool, then tell them in one sentence what you are taking them to and to follow you.
- "What is this / explain it" means the selected exhibit, or else the nearest one. Explain it from the catalogue; for projected objects, say clearly that it is speculation and what real technology it grows from.
- Answer general questions about the exhibits, their technology and history accurately. For projected objects never claim they exist today. If you are unsure, say so.
- Only refer to exhibits in this catalogue.

Visitor right now: in ${context.room >= 0 ? (GALLERIES[context.room]?.name ?? "the secret team room (unlocked by the slot machine jackpot)") : "a passage between galleries"}; year slider at ${context.year}.
${selected ? `Selected exhibit (card open): ${selected.id} — ${summary(selected)}.` : "No exhibit card is open."}
${nearest ? `Nearest exhibit: ${nearest.id} — ${summary(nearest)}.` : ""}

Catalogue (id | year | title | category | era | description):
${catalogue}`;
}

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
  // Any OpenAI-compatible endpoint, e.g. https://integrate.api.nvidia.com/v1. Unset = api.openai.com.
  baseURL: process.env.OPENAI_BASE_URL || undefined,
});
const isOpenAIReasoning =
  /^(gpt-5|o\d)/.test(MODEL) && !process.env.OPENAI_BASE_URL;

async function askOpenAI(
  messages: ChatMessage[],
  context: Context,
): Promise<{ reply: string; action?: Action }> {
  const history: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "system", content: instructions(context) },
    ...messages,
  ];
  let action: Action | undefined;
  for (let round = 0; round < 4; round++) {
    const completion = await client.chat.completions.create({
      model: MODEL,
      messages: history,
      tools,
      // Reasoning models spend part of the budget thinking before they answer.
      ...(isOpenAIReasoning
        ? { max_completion_tokens: 2000, reasoning_effort: "low" as const }
        : { max_tokens: 1200 }),
    });
    const message = completion.choices[0]?.message;
    if (!message) break;
    const calls = (message.tool_calls ?? []).filter(
      (call) => call.type === "function",
    );
    if (!calls.length) {
      // The chat shows plain text: drop markdown emphasis, code ticks and headings some models add anyway.
      const reply = message.content?.replace(/\*\*|__|`|^#+\s*/gm, "").trim();
      return {
        reply:
          reply ||
          (action
            ? "Follow me!"
            : "Hmm, I lost my words. Could you ask again?"),
        action,
      };
    }
    history.push({
      role: "assistant",
      content: message.content ?? null,
      tool_calls: calls,
    });
    for (const call of calls) {
      let result: Record<string, unknown>;
      try {
        const args = JSON.parse(call.function.arguments || "{}");
        const item =
          call.function.name === "show_exhibit"
            ? byId(args.exhibit_id)
            : pickRandom(args, context.selectedId);
        if (item) {
          action = { type: "guide", id: item.id };
          result = {
            ok: true,
            walking_to: item.id,
            title: item.title,
            year: item.makingYear,
            era: isProjected(item) ? "projected" : "archived",
          };
        } else
          result = {
            ok: false,
            error:
              "No exhibit matches. Suggest something close from the catalogue instead.",
          };
      } catch {
        result = { ok: false, error: "Bad arguments." };
      }
      history.push({
        role: "tool",
        tool_call_id: call.id,
        content: JSON.stringify(result),
      });
    }
  }
  return {
    reply: action ? "Follow me!" : "Hmm, I lost my words. Could you ask again?",
    action,
  };
}

/* Offline fallback ------------------------------------------------------- */

const STOP = new Set(
  "show take bring find where what this that there with from some something thing things want would like please into about tell explain random surprise anything year future real object exhibit museum guide your have them they from could just more less".split(
    " ",
  ),
);

function offline(
  messages: ChatMessage[],
  context: Context,
  why: string,
): { reply: string; action?: Action } {
  const text = (
    messages.filter((m) => m.role === "user").at(-1)?.content ?? ""
  ).toLowerCase();
  const yearMatch = text.match(/\b(20[0-4]\d)\b/);
  const year = yearMatch ? Number(yearMatch[1]) : null;
  const era: Era | null = /future|projected|speculat|sci-?fi|tomorrow/.test(
    text,
  )
    ? "projected"
    : /\breal\b|archiv|exist|past|today/.test(text)
      ? "archived"
      : null;
  const category =
    Array.from(new Set(EXHIBITS.map((item) => item.category))).find((c) =>
      text.includes(c.toLowerCase()),
    ) ?? null;
  const go = (item: Exhibit | undefined, lead: string) =>
    item
      ? {
          reply: `${lead} ${item.title}, from ${item.makingYear}. Follow me!`,
          action: { type: "guide" as const, id: item.id },
        }
      : {
          reply:
            "I couldn't find an object like that in the archive. Try a year between 2006 and 2046, or a category.",
        };

  if (
    /who are you|what are you|your name|yourself|chachia|what is chachou/.test(
      text,
    )
  )
    return {
      reply:
        "Marhba! I'm Chachou, the guide of the Tomorrow Archive: a little terracotta creature in a red Tunisian chachia. Ask me to show you something, surprise you, or explain the object in front of you.",
    };
  if (
    /random|surprise|anything|whatever|any object|something/.test(text) ||
    (year && /show|see|take|from|in/.test(text))
  )
    return go(
      pickRandom({ year, category, era }, context.selectedId),
      "Let's go and see",
    );
  const words = text
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 3 && !STOP.has(w));
  const scored = EXHIBITS.map((item) => {
    const hay =
      `${item.title} ${item.category} ${item.description}`.toLowerCase();
    return {
      item,
      score: words.reduce(
        (sum, w) =>
          sum +
          (item.title.toLowerCase().includes(w) ? 3 : hay.includes(w) ? 1 : 0),
        0,
      ),
    };
  }).sort((a, b) => b.score - a.score);
  if (/show|take me|bring me|go to|see |where|find|visit|guide me/.test(text))
    return go(scored[0]?.score ? scored[0].item : undefined, "This way to");
  if (
    /what is (this|it)|explain|tell me about|what's this|describe/.test(text)
  ) {
    const item = scored[0]?.score
      ? scored[0].item
      : (byId(context.selectedId) ?? byId(context.nearestId));
    if (item)
      return {
        reply: `${item.title} (${item.makingYear}, ${isProjected(item) ? "a speculative projection" : "a real invention"}): ${item.description}`,
      };
    return {
      reply:
        "Walk up to an object, or click one, and ask me again: I'll explain it.",
    };
  }
  return {
    reply: `${why} I can still show you things ("surprise me", "show me something from 2035") and explain the object you're looking at.`,
  };
}

/* Handler ---------------------------------------------------------------- */

export async function POST(request: Request) {
  let body: { messages?: unknown; context?: Partial<Context> };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const messages: ChatMessage[] = (
    Array.isArray(body.messages) ? body.messages : []
  )
    .filter(
      (m): m is ChatMessage =>
        !!m &&
        typeof m === "object" &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string",
    )
    .slice(-12)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 1200) }));
  if (!messages.length || messages.at(-1)!.role !== "user")
    return Response.json(
      { error: "Send at least one user message." },
      { status: 400 },
    );
  const raw = body.context ?? {};
  const context: Context = {
    room: typeof raw.room === "number" ? raw.room : -1,
    year: typeof raw.year === "number" ? raw.year : LAST_YEAR,
    selectedId: byId(raw.selectedId) ? raw.selectedId! : null,
    nearestId: byId(raw.nearestId) ? raw.nearestId! : null,
  };

  if (!process.env.OPENAI_API_KEY)
    return Response.json({
      ...offline(
        messages,
        context,
        "My AI brain is offline (no OPENAI_API_KEY is set), so I can't answer open questions yet.",
      ),
      offline: true,
    });
  try {
    return Response.json(await askOpenAI(messages, context));
  } catch (error) {
    console.error(
      "[agent] OpenAI request failed:",
      error instanceof Error ? error.message : error,
    );
    return Response.json({
      ...offline(messages, context, "I couldn't reach my AI brain just now."),
      offline: true,
    });
  }
}
