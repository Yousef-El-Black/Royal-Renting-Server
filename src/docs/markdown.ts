import {
  JsonSchema,
  SECTIONS,
  accessText,
  allErrors,
  describe,
  examplePath,
  pathParams,
} from "./openapi";
import { Endpoint } from "./types";

const cell = (text: string) => text.replace(/\|/g, "\\|").replace(/\n/g, " ");

const typeOf = (schema: JsonSchema): string => {
  if (schema.const !== undefined) return `\`${schema.const}\``;
  if (schema.enum) return schema.enum.map((value) => `\`${value}\``).join(", ");
  const options = schema.anyOf ?? schema.oneOf;
  if (options) {
    return [...new Set(options.map(typeOf))].join(" or ");
  }
  if (schema.type === "array") return `list of ${typeOf(schema.items ?? {})}`;
  if (schema.format === "date-time") return "date and time";
  if (schema.format === "email") return "email";
  if (schema.type === "integer") return "whole number";
  if (schema.type === "boolean") return "`true` or `false`";
  if (String(schema.pattern).startsWith("^[0-9a-f]{24}")) return "id";
  if (schema.type === "string") return "text";
  return schema.type ?? "any";
};

const limitsOf = (schema: JsonSchema) => {
  const { minimum, maximum, minLength, maxLength, minItems, maxItems } = schema;
  const range = (min: unknown, max: unknown, unit: string) => {
    if (min !== undefined && max !== undefined) {
      return min === max ? `Exactly ${min}${unit}` : `${min} to ${max}${unit}`;
    }
    if (max !== undefined) return `Up to ${max}${unit}`;
    return min !== undefined ? `At least ${min}${unit}` : "";
  };
  return [
    range(minimum, maximum, ""),
    range(minLength, maxLength, " characters"),
    range(minItems, maxItems, " items"),
    schema.default !== undefined &&
    schema.default !== "" &&
    typeof schema.default !== "object"
      ? `\`${schema.default}\` when left out`
      : "",
  ].filter(Boolean);
};

type Row = { name: string; type: string; required: string; notes: string };

const rowsOf = (schema: JsonSchema, prefix = ""): Row[] =>
  Object.entries(schema.properties ?? {}).flatMap(([key, field]) => {
    const name = `${prefix}${key}`;
    const item = field.type === "array" ? (field.items ?? {}) : field;
    // { ar, en, ... } is one text to whoever sends it.
    const isText = Boolean(item.properties?.ar && item.properties?.en);
    const choices = (field.anyOf ?? field.oneOf ?? item.oneOf ?? []).filter(
      ({ properties }) => properties,
    );
    const nested = field.type === "array" ? `${name}[].` : `${name}.`;
    const inner = isText
      ? []
      : item.properties
        ? rowsOf(item, nested)
        : choices.length
          ? rowsOf(merge(choices), nested)
          : [];
    const text = 'text in each language, as in `{ "ar", "en", "fr" }`';
    const limits = isText
      ? limitsOf(item.properties!.en).filter(
          (limit) => !limit.includes("left out"),
        )
      : limitsOf(field);
    // The type already says what every text in several languages is.
    const description =
      field.description ??
      field.anyOf?.find((option) => option.description)?.description;
    const own = description?.startsWith("Arabic, English") ? "" : description;
    return [
      {
        name,
        type: isText
          ? field.type === "array"
            ? `list of ${text}`
            : text
          : typeOf(field),
        required: schema.required?.includes(key) ? "yes" : "",
        notes: [own, ...limits].filter(Boolean).join(". "),
      },
      ...inner,
    ];
  });

// Shapes to choose from, shown as one: only what all of them need is required.
const merge = (options: JsonSchema[]): JsonSchema => {
  const properties: Record<string, JsonSchema> = {};
  for (const option of options) {
    for (const [name, field] of Object.entries(option.properties ?? {})) {
      const old = properties[name];
      properties[name] =
        old?.const !== undefined || old?.enum
          ? {
              ...old,
              const: undefined,
              enum: [...(old.enum ?? [old.const]), field.const],
            }
          : field;
    }
  }
  return {
    properties,
    required: Object.keys(properties).filter((name) =>
      options.every(({ required }) => required?.includes(name)),
    ),
  };
};

const table = (schema: JsonSchema) => {
  const list = schema.type === "array";
  const shape = list ? (schema.items ?? {}) : schema;
  const options = shape.oneOf ?? shape.anyOf;
  const rows = rowsOf(options ? merge(options) : shape, list ? "[]." : "");
  if (!rows.length) {
    return "An object with a language code for each text, as in the example.";
  }
  return [
    "| Field | Type | Required | Notes |",
    "| --- | --- | --- | --- |",
    ...rows.map(
      ({ name, type, required, notes }) =>
        `| \`${name}\` | ${cell(type)} | ${required} | ${cell(notes)} |`,
    ),
  ].join("\n");
};

const request = (endpoint: Endpoint) => {
  const { method, path, query, body, files, example, access, localized } =
    endpoint;
  const search =
    query && example
      ? `?${Object.entries(example)
          .map(([name, value]) => `${name}=${value}`)
          .join("&")}`
      : "";
  return [
    "```http",
    `${method.toUpperCase()} /api${examplePath(path)}${search}`,
    ...(access === "public" ? [] : ["Authorization: Bearer ACCESS_TOKEN"]),
    ...(localized ? ["X-Locale: ar"] : []),
    ...(files
      ? ["Content-Type: multipart/form-data"]
      : body
        ? ["Content-Type: application/json"]
        : []),
    ...(body && example && !files
      ? ["", JSON.stringify(example, null, 2)]
      : []),
    "```",
  ].join("\n");
};

const section = (endpoint: Endpoint) => {
  const { method, path, title, params, query, body, files, fields } = endpoint;
  const parts = [
    `### ${title}`,
    `\`${method.toUpperCase()} /api${path}\``,
    `**Who can call it:** ${accessText(endpoint)}.`,
    endpoint.description,
    pathParams(path).length &&
      `**In the path**\n\n${pathParams(path)
        .map(
          (name) =>
            `- \`${name}\`: ${params?.[name] ?? "The `_id` of the item"}`,
        )
        .join("\n")}`,
    query && `**After the \`?\`**\n\n${table(describe(query, fields))}`,
    body &&
      `**${files ? "Form fields" : "Body"}**\n\n${table(describe(body, fields))}`,
    files &&
      `**Photos in the form**\n\n${Object.entries(files)
        .map(
          ([name, { description, required }]) =>
            `- \`${name}\`${required ? " (required)" : ""}: ${description}`,
        )
        .join("\n")}`,
    `**Example**\n\n${request(endpoint)}`,
    `**Answer:** \`${endpoint.status ?? 200}\`. ${endpoint.returns}.`,
    Object.keys(allErrors(endpoint)).length &&
      `**Errors**\n\n${Object.entries(allErrors(endpoint))
        .map(([status, text]) => `- \`${status}\`: ${text}`)
        .join("\n")}`,
  ];
  return parts.filter(Boolean).join("\n\n");
};

const anchor = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, "")
    .replace(/ /g, "-");

export const buildMarkdown = () =>
  `${[
    "# API reference",
    "Written by `npm run docs` from `src/docs`. Change it there, not here. The running server shows the same reference at `/api/docs`, where every endpoint can be tried.",
    "- Send `Authorization: Bearer <accessToken>` where an endpoint needs signing in.\n- `X-Locale` is the language of the answer, such as `ar`, `en` or `fr`. One that the app doesn't offer gets English.\n- Days look like `2026-12-24`, prices are whole EGP, and ids are 24 characters long.\n- Errors have a `message` to show, and `errors` with each `field` when some fields aren't valid.",
    SECTIONS.map(({ name }) => `- [${name}](#${anchor(name)})`).join("\n"),
    ...SECTIONS.flatMap(({ name, description, endpoints }) => [
      `## ${name}`,
      description,
      ...endpoints.map(section),
    ]).filter(Boolean),
  ].join("\n\n")}\n`;
