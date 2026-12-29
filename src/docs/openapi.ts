import { z } from "zod";
import { accountSections } from "./account";
import { bookingSections } from "./bookings";
import { contentSections } from "./content";
import { listingSections } from "./listings";
import { Endpoint, ID, Section } from "./types";

export const SECTIONS: Section[] = [
  ...accountSections,
  ...listingSections,
  ...bookingSections,
  ...contentSections,
];

export type JsonSchema = {
  type?: string;
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  anyOf?: JsonSchema[];
  oneOf?: JsonSchema[];
  enum?: unknown[];
  const?: unknown;
  default?: unknown;
  [key: string]: unknown;
};

const HUGE = Number.MAX_SAFE_INTEGER;

// The same schema that checks the request, so the two can't drift apart.
const toJson = (schema: z.ZodType): JsonSchema => {
  const { $schema, ...json } = z.toJSONSchema(schema, {
    io: "input",
    unrepresentable: "any",
    override: ({ zodSchema, jsonSchema }) => {
      const { def } = zodSchema._zod;
      // z.preprocess() hides the fields' types behind its function.
      if (def.type === "pipe" && def.in._zod.def.type === "transform") {
        Object.assign(jsonSchema, toJson(def.out as z.ZodType));
      }
      // Whole numbers without a limit get the largest one there is.
      if (jsonSchema.maximum === HUGE) delete jsonSchema.maximum;
      if (jsonSchema.minimum === -HUGE) delete jsonSchema.minimum;
    },
  }) as JsonSchema;
  return json;
};

export const describe = (
  schema: z.ZodType,
  fields: Record<string, string> = {},
): JsonSchema => {
  const json = toJson(schema);
  for (const [name, description] of Object.entries(fields)) {
    if (json.properties?.[name]) {
      json.properties[name].description = description;
    }
  }
  return json;
};

export const accessText = ({ access }: Endpoint) => {
  if (access === "public") return "Anyone, without signing in";
  if (access === "guest") return "A signed-in guest";
  if (access === "staff") return "Any signed-in staff member";
  return `Staff with ${access.map((name) => `\`${name}\``).join(" or ")}`;
};

export const pathParams = (path: string) =>
  [...path.matchAll(/:(\w+)/g)].map(([, name]) => name);

const parameters = ({
  path,
  params,
  query,
  fields,
  example,
  localized,
}: Endpoint) => {
  const list: object[] = pathParams(path).map((name) => ({
    name,
    in: "path",
    required: true,
    description: params?.[name] ?? "The `_id` of the item",
    schema: { type: "string" },
  }));
  if (query) {
    const { properties = {}, required = [] } = describe(query, fields);
    for (const [name, { description, ...schema }] of Object.entries(
      properties,
    )) {
      list.push({
        name,
        in: "query",
        required: required.includes(name),
        description,
        schema,
        ...(example?.[name] !== undefined && { example: example[name] }),
      });
    }
  }
  if (localized) list.push({ $ref: "#/components/parameters/Locale" });
  return list;
};

const requestBody = ({ body, files, fields, example, query }: Endpoint) => {
  if (!body && !files) return undefined;
  const schema: JsonSchema = body ? describe(body, fields) : { type: "object" };
  if (!files) {
    return {
      required: !!schema.required?.length,
      content: { "application/json": { schema, example } },
    };
  }
  const photo = { type: "string", format: "binary" };
  const form = {
    ...schema,
    properties: {
      ...schema.properties,
      ...Object.fromEntries(
        Object.entries(files).map(([name, { description, many }]) => [
          name,
          many
            ? { type: "array", items: photo, description }
            : { ...photo, description },
        ]),
      ),
    },
    required: [
      ...(schema.required ?? []),
      ...Object.keys(files).filter((name) => files[name].required),
    ],
  };
  return {
    required: true,
    content: {
      "multipart/form-data": { schema: form },
      // Without a required photo, plain JSON works too.
      ...(body &&
        !Object.values(files).some(({ required }) => required) && {
          "application/json": { schema, example: query ? undefined : example },
        }),
    },
  };
};

// Answers that depend only on the kind of endpoint.
export const allErrors = (endpoint: Endpoint): Record<string, string> => {
  const errors: Record<string, string> = {};
  if (endpoint.body || endpoint.query) {
    errors[400] =
      "A field isn't valid. `errors` lists each `field` and `message`";
  }
  if (endpoint.access !== "public") {
    errors[401] = "Not signed in, or signed out since";
  }
  if (Array.isArray(endpoint.access)) {
    errors[403] = "The account doesn't have this permission";
  }
  if (pathParams(endpoint.path).length) errors[404] = "Not found";
  return { ...errors, ...endpoint.errors };
};

const operation = (endpoint: Endpoint, tag: string) => ({
  tags: [tag],
  summary: endpoint.title,
  description: [
    `**Who can call it:** ${accessText(endpoint)}.`,
    endpoint.description,
  ]
    .filter(Boolean)
    .join("\n\n"),
  parameters: parameters(endpoint),
  requestBody: requestBody(endpoint),
  ...(endpoint.access !== "public" && { security: [{ bearer: [] }] }),
  responses: {
    [endpoint.status ?? 200]: { description: endpoint.returns },
    ...Object.fromEntries(
      Object.entries(allErrors(endpoint)).map(([status, description]) => [
        status,
        {
          description,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/Error" },
            },
          },
        },
      ]),
    ),
  },
});

export const buildOpenApi = () => {
  const paths: Record<string, Record<string, object>> = {};
  for (const { name, endpoints } of SECTIONS) {
    for (const endpoint of endpoints) {
      const path = `/api${endpoint.path.replace(/:(\w+)/g, "{$1}")}`;
      paths[path] = {
        ...paths[path],
        [endpoint.method]: operation(endpoint, name),
      };
    }
  }
  return {
    openapi: "3.1.0",
    info: {
      title: "Royal Rent API",
      version: "1.0.0",
      description:
        "The API of the Royal Rent app and its dashboard. Sign in first, then press **Authorize** and paste the `accessToken`.\n\nErrors have a `message` to show, and `errors` when some fields aren't valid.",
    },
    // The same address that serves this page.
    servers: [{ url: "/" }],
    tags: SECTIONS.map(({ name, description }) => ({ name, description })),
    paths,
    components: {
      securitySchemes: { bearer: { type: "http", scheme: "bearer" } },
      parameters: {
        Locale: {
          name: "X-Locale",
          in: "header",
          description:
            "The language of the texts, such as `ar`, `en` or `fr`. One that the app doesn't offer gets English",
          schema: { type: "string", default: "en" },
        },
      },
      schemas: {
        Error: {
          type: "object",
          properties: {
            message: { type: "string" },
            errors: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  field: { type: "string" },
                  message: { type: "string" },
                },
              },
            },
          },
          required: ["message"],
        },
      },
    },
  };
};

// A path to try, with an id in place of ":id".
export const examplePath = (path: string) =>
  path.replace(/:(\w+)/g, (_match, name: string) =>
    name === "id" || name.endsWith("Id") ? ID : `{${name}}`,
  );
