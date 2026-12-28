import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import request from "supertest";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import app from "../src/app";
import ApartmentsModel from "../src/models/apartments.model";
import StaffModel from "../src/models/staff.model";
import { startSession } from "../src/utils/sessions";

let mongo: MongoMemoryServer;
const tokens: Record<string, string> = {};

const call =
  (method: "get" | "post" | "put" | "patch" | "delete") =>
  (as: string, path: string, body?: object) => {
    const req = request(app)
      [method](`/api${path}`)
      .set("Authorization", `Bearer ${tokens[as]}`);
    return body ? req.send(body) : req;
  };
const get = call("get");
const post = call("post");
const put = call("put");
const patch = call("patch");
const del = call("delete");

const member = async (name: string, role: string) => {
  const staff = await StaffModel.create({
    name,
    email: `${name}@example.com`,
    role,
    status: "active",
    passwordHash: "x",
  });
  tokens[name] = (await startSession("staff", staff._id, 864000)).accessToken;
  return staff;
};

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

beforeEach(async () => {
  await Promise.all(
    Object.values(mongoose.models).map((m) => m.deleteMany({})),
  );
  await member("admin", "system_admin");
  await member("editor", "content_manager");
});

describe("Added roles", () => {
  const add = (body: object = {}) =>
    post("admin", "/staff/roles", {
      name: "Reception",
      permissions: ["bookings:manage"],
      ...body,
    });

  it("gives members exactly the role's permissions, at once", async () => {
    const { body: role } = await add();
    const invited = await post("admin", "/staff", {
      name: "Laila",
      email: "laila@example.com",
      role: role.role,
    });
    expect(invited.status).toBe(201);
    expect(invited.body).toMatchObject({
      roleName: "Reception",
      permissions: ["bookings:manage"],
    });

    await member("omar", role.role);
    expect((await get("omar", "/bookings/manage")).status).toBe(200);
    expect((await get("omar", "/payments")).status).toBe(403);
    expect((await get("omar", "/staff")).status).toBe(403);
    await patch("admin", `/staff/roles/${role.role}`, {
      permissions: ["payments:view"],
    });
    expect((await get("omar", "/bookings/manage")).status).toBe(403);
    expect((await get("omar", "/payments")).status).toBe(200);
    expect((await get("omar", "/staff/me")).body.permissions).toEqual([
      "payments:view",
    ]);
  });

  it("lists, renames and deletes them", async () => {
    const { body: role } = await add();
    expect((await get("admin", "/staff/roles")).body).toHaveLength(5);
    expect((await add()).status).toBe(409);
    expect((await add({ name: "X1", permissions: [] })).status).toBe(400);
    expect((await add({ name: "X2", permissions: ["all"] })).status).toBe(400);

    const omar = await member("omar", role.role);
    const path = `/staff/roles/${role.role}`;
    expect((await del("admin", path)).status).toBe(409);
    await patch("admin", `/staff/${omar.id}`, { role: "accountant" });
    expect((await del("admin", path)).status).toBe(200);
    const gone = await patch("admin", `/staff/${omar.id}`, { role: role.role });
    expect(gone.status).toBe(400);
  });

  it("is only for staff who manage the team", async () => {
    const res = await post("editor", "/staff/roles", {
      name: "Mine",
      permissions: ["settings:manage"],
    });
    expect(res.status).toBe(403);
    const { body: role } = await add({ permissions: ["settings:manage"] });
    await member("sara", role.role);
    const own = await patch("sara", `/staff/roles/${role.role}`, {
      permissions: ["bookings:manage"],
    });
    expect(own.status).toBe(400);
  });
});

describe("Times and rules", () => {
  it("logs what changed and who changed it", async () => {
    const save = (body: object) => put("admin", "/booking-rules", body);
    await save({ freeCancelHours: 48, checkInTime: "15:00" });
    await save({ checkInTime: "15:00" });
    await save({ lateCheckOut: "not_available", refundDaysTo: 14 });
    expect((await save({ refundDaysFrom: 20 })).status).toBe(400);
    const { body } = await get("admin", "/booking-rules/changes");
    expect(body.total).toBe(2);
    expect(body.changes[1]).toMatchObject({
      staffName: "admin",
      changes: [{ rule: "checkInTime", from: "14:00", to: "15:00" }],
    });
    expect((await get("editor", "/booking-rules/changes")).status).toBe(403);
  });

  it("lists apartments with their own times and minimum stay", async () => {
    const base = {
      longitude: 31,
      latitude: 30,
      area: 100,
      guestCapacity: 4,
      baths: 1,
      bedrooms: 2,
      price: 1000,
    };
    await ApartmentsModel.create([
      { ...base, details: [{ lang: "en", title: "Same", address: "A" }] },
      {
        ...base,
        minStay: 3,
        checkInGuide: { checkInTime: "16:00", checkOutTime: "12:00" },
        details: [{ lang: "en", title: "Olive", address: "A" }],
      },
    ]);
    const { body } = await get("admin", "/booking-rules/exceptions");
    expect(body).toMatchObject([
      { title: "Olive", rules: { checkInTime: "16:00", minStay: 3 } },
    ]);
    expect(Object.keys(body[0].rules)).toHaveLength(2);
  });
});
