import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import app from "../src/app";
import { PERMISSIONS } from "../src/config/roles";
import { buildMarkdown } from "../src/docs/markdown";
import { SECTIONS, examplePath } from "../src/docs/openapi";
import RolesModel from "../src/models/roles.model";
import StaffModel from "../src/models/staff.model";
import { startSession } from "../src/utils/sessions";

const endpoints = SECTIONS.flatMap((section) => section.endpoints);
const nameOf = ({ method, path }: { method: string; path: string }) =>
  `${method} ${path}`;
const source = (file: string) =>
  readFileSync(path.join(__dirname, "../src/api", file), "utf8");

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

describe("API reference", () => {
  it("describes every endpoint, and no others", () => {
    const mounts = new Map(
      [...source("index.ts").matchAll(/use\("([^"]+)", (\w+)\)/g)].map(
        ([, mount, router]) => [router, mount],
      ),
    );
    const routes = readdirSync(path.join(__dirname, "../src/api/routes"))
      .filter((file) => file !== "docs.routes.ts")
      .flatMap((file) =>
        [
          ...source(`routes/${file}`).matchAll(
            /(\w+Router)\.(get|post|put|patch|delete)\(\s*"([^"]+)"/g,
          ),
        ].map(([, router, method, route]) => {
          expect(mounts.has(router)).toBe(true);
          return `${method} ${mounts.get(router)}${route === "/" ? "" : route}`;
        }),
      );
    // Each page of the app's content has its own description.
    const described = endpoints.map((endpoint) =>
      nameOf(endpoint).replace(
        /^put \/content\/manage\/\w+$/,
        "put /content/manage/:key",
      ),
    );
    expect(routes.length).toBeGreaterThan(150);
    expect([...new Set(described)].sort()).toEqual(routes.sort());
  });

  it("has examples that the server accepts", () => {
    for (const endpoint of endpoints) {
      const schema = endpoint.body ?? endpoint.query;
      if (!schema) continue;
      if (endpoint.body)
        expect(endpoint.example, nameOf(endpoint)).toBeTruthy();
      if (!endpoint.example) continue;
      const { error } = schema.safeParse(endpoint.example);
      expect(error, nameOf(endpoint)).toBe(undefined);
    }
  });

  it("only has notes on fields that exist", () => {
    for (const { method, path: route, body, query, fields } of endpoints) {
      const shape = (body ?? query) as { shape?: object } | undefined;
      if (!fields || !shape?.shape) continue;
      const known = Object.keys(shape.shape);
      const unknown = Object.keys(fields).filter(
        (name) => !known.includes(name),
      );
      expect(unknown, `${method} ${route}`).toEqual([]);
    }
  });

  it("says correctly who can call each endpoint", async () => {
    const tokenWith = async (permissions: readonly string[]) => {
      const key = permissions.join() || "none";
      const role = await RolesModel.create({ name: key, permissions });
      const staff = await StaffModel.create({
        name: "Someone",
        email: `${role.id}@example.com`,
        role: role.id,
        status: "active",
        passwordHash: "x",
      });
      return (await startSession("staff", staff._id, 864000)).accessToken;
    };
    const send = (
      { method, path: route }: (typeof endpoints)[number],
      token?: string,
    ) => {
      const url = `/api${examplePath(route)}`
        .replace("{key}", "home")
        .replace(/[{}]/g, "");
      const call = request(app)[method](url);
      return token ? call.set("Authorization", `Bearer ${token}`) : call;
    };
    const tokens = new Map<string, string>();
    for (const permission of PERMISSIONS) {
      tokens.set(permission, await tokenWith([permission]));
      const others = PERMISSIONS.filter((item) => item !== permission);
      tokens.set(`not ${permission}`, await tokenWith(others));
    }
    for (const endpoint of endpoints) {
      const { access } = endpoint;
      const signedOut = await send(endpoint);
      if (access === "public") {
        // Refreshing without a token is a bad request, not a missing sign-in.
        expect(signedOut.status, nameOf(endpoint)).not.toBe(401);
        continue;
      }
      expect(signedOut.status, nameOf(endpoint)).toBe(401);
      const anyStaff = await send(endpoint, tokens.get("ids:review"));
      if (access === "guest") {
        expect(anyStaff.status, nameOf(endpoint)).toBe(403);
      }
      if (access === "staff") {
        expect(anyStaff.status, nameOf(endpoint)).toBe(200);
      }
      if (!Array.isArray(access)) continue;
      const allowed = await send(endpoint, tokens.get(access[0]));
      expect(allowed.status, nameOf(endpoint)).not.toBe(403);
      if (access.length === 1) {
        const refused = await send(endpoint, tokens.get(`not ${access[0]}`));
        expect(refused.status, nameOf(endpoint)).toBe(403);
      }
    }
  }, 60_000);

  it("is served by the server, and docs/API.md is up to date", async () => {
    const page = await request(app).get("/api/docs/");
    expect(page.status).toBe(200);
    expect(page.text).toContain("Royal Rent API");
    const { body } = await request(app).get("/api/docs/openapi.json");
    const search = body.paths["/api/apartments/search"].get;
    expect(
      search.parameters.find(({ name }: { name: string }) => name === "sort")
        .schema.enum,
    ).toContain("price_asc");
    // If this fails, run "npm run docs".
    expect(readFileSync(path.join(__dirname, "../docs/API.md"), "utf8")).toBe(
      buildMarkdown(),
    );
  });
});
