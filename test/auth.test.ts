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

const email = vi.hoisted(() => ({
  sendSignInCode: vi.fn(),
  sendStaffInvite: vi.fn(),
  sendPasswordReset: vi.fn(),
}));
vi.mock("../src/utils/email", () => email);

import app from "../src/app";
import ApartmentsModel from "../src/models/apartments.model";
import GuestsModel from "../src/models/guests.model";
import SignInCodesModel from "../src/models/signInCodes.model";
import StaffModel from "../src/models/staff.model";
import { createPasswordToken } from "../src/utils/staffPasswords";

const PASSWORD = "a-long-password";
let mongo: MongoMemoryServer;
let ip = 0;

// Each test calls from its own address, so the limit per IP doesn't mix them.
const post = (path: string, body: object, token?: string) => {
  const call = request(app)
    .post(`/api${path}`)
    .set("X-Forwarded-For", `10.0.0.${ip}`);
  if (token) call.set("Authorization", `Bearer ${token}`);
  return call.send(body);
};
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const lastCode = () => email.sendSignInCode.mock.lastCall![1] as string;
const wrongCode = (code: string) =>
  String((Number(code) + 1) % 10 ** code.length).padStart(code.length, "0");

const signInGuest = async (address: string) => {
  await post("/auth/guest/code", { email: address });
  return post("/auth/guest/verify", { email: address, code: lastCode() });
};

const createStaff = async (role: string, address = `${role}@example.com`) => {
  const staff = await StaffModel.create({ name: role, email: address, role });
  const token = await createPasswordToken(staff, 60);
  await post("/auth/staff/set-password", { token, password: PASSWORD });
  return staff;
};

const signInStaff = async (role: string, extra = {}) => {
  const login = await post("/auth/staff/login", {
    email: `${role}@example.com`,
    password: PASSWORD,
    ...extra,
  });
  return post("/auth/staff/verify", {
    challengeToken: login.body.challengeToken,
    code: lastCode(),
  });
};

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

beforeEach(async () => {
  ip += 1;
  vi.clearAllMocks();
  await Promise.all(
    Object.values(mongoose.models).map((m) => m.deleteMany({})),
  );
});

describe("Guest sign-in", () => {
  it("sends a 4-digit code and creates the account on first sign-in", async () => {
    const sent = await request(app)
      .post("/api/auth/guest/code")
      .set("X-Locale", "ar")
      .send({ email: "  Guest@Example.com " });
    expect(sent.status).toBe(200);
    expect(sent.body).toMatchObject({
      expiresInSeconds: 600,
      resendAfterSeconds: 60,
    });
    expect(JSON.stringify(sent.body)).not.toContain(lastCode());
    expect(email.sendSignInCode).toHaveBeenCalledWith(
      "guest@example.com",
      expect.stringMatching(/^\d{4}$/),
      "ar",
    );

    const verified = await post("/auth/guest/verify", {
      email: "guest@example.com",
      code: lastCode(),
    });
    expect(verified.status).toBe(200);
    expect(verified.body.guest).toMatchObject({
      email: "guest@example.com",
      profileComplete: false,
    });
    expect(await GuestsModel.countDocuments()).toBe(1);
  });

  it("completes the profile and ignores fields the guest can't set", async () => {
    const { body } = await signInGuest("guest@example.com");
    const res = await request(app)
      .patch("/api/guests/me")
      .set(bearer(body.accessToken))
      .send({
        fullName: "Ahmed Hussien",
        offersOptIn: true,
        status: "blocked",
        email: "other@example.com",
      });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      fullName: "Ahmed Hussien",
      email: "guest@example.com",
      offersOptIn: true,
      profileComplete: true,
    });
    expect((await GuestsModel.findOne())!.status).toBe("active");
  });

  it("stops after 5 wrong codes, even when they arrive together", async () => {
    await post("/auth/guest/code", { email: "guest@example.com" });
    const code = lastCode();
    const tries = await Promise.all(
      Array.from({ length: 8 }, () =>
        post("/auth/guest/verify", {
          email: "guest@example.com",
          code: wrongCode(code),
        }),
      ),
    );
    expect(
      tries.filter((r) => r.body.message === "Incorrect code"),
    ).toHaveLength(5);
    const res = await post("/auth/guest/verify", {
      email: "guest@example.com",
      code,
    });
    expect(res.status).toBe(400);
  });

  it("accepts a code only once", async () => {
    await post("/auth/guest/code", { email: "guest@example.com" });
    const body = { email: "guest@example.com", code: lastCode() };
    const results = await Promise.all([
      post("/auth/guest/verify", body),
      post("/auth/guest/verify", body),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
  });

  it("rejects an expired code", async () => {
    await post("/auth/guest/code", { email: "guest@example.com" });
    await SignInCodesModel.updateOne({}, { expiresAt: new Date(0) });
    const res = await post("/auth/guest/verify", {
      email: "guest@example.com",
      code: lastCode(),
    });
    expect(res.status).toBe(400);
  });

  it("limits resending to every 60 seconds and 10 codes a day", async () => {
    const send = () => post("/auth/guest/code", { email: "guest@example.com" });
    expect((await send()).status).toBe(200);
    const early = await send();
    expect(early.status).toBe(429);
    expect(early.body.retryAfterSeconds).toBeLessThanOrEqual(60);

    const past = new Date(Date.now() - 61_000);
    await SignInCodesModel.updateOne({}, { lastSentAt: past });
    expect((await send()).status).toBe(200);

    await SignInCodesModel.updateOne({}, { lastSentAt: past, sentCount: 10 });
    const capped = await send();
    expect(capped.status).toBe(429);
    expect(capped.body.retryAfterSeconds).toBeGreaterThan(3600);
  });

  it("lets the guest retry at once when the email fails", async () => {
    email.sendSignInCode.mockRejectedValueOnce(new Error("smtp down"));
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    const send = () => post("/auth/guest/code", { email: "guest@example.com" });
    expect((await send()).status).toBe(500);
    expect((await send()).status).toBe(200);
  });

  it("locks out a blocked guest who is already signed in", async () => {
    const { body } = await signInGuest("guest@example.com");
    await GuestsModel.updateOne({}, { status: "blocked" });
    const res = await request(app)
      .get("/api/guests/me")
      .set(bearer(body.accessToken));
    expect(res.status).toBe(403);
  });

  it("rejects values that are not text", async () => {
    const res = await post("/auth/guest/verify", {
      email: { $ne: null },
      code: { $ne: null },
    });
    expect(res.status).toBe(400);
  });
});

describe("Sessions", () => {
  it("replaces the refresh token and ends the session if the old one returns", async () => {
    const { body } = await signInGuest("guest@example.com");
    const next = await post("/auth/refresh", {
      refreshToken: body.refreshToken,
    });
    expect(next.status).toBe(200);
    expect(next.body.refreshToken).not.toBe(body.refreshToken);

    const reused = await post("/auth/refresh", {
      refreshToken: body.refreshToken,
    });
    expect(reused.status).toBe(401);
    const after = await post("/auth/refresh", {
      refreshToken: next.body.refreshToken,
    });
    expect(after.status).toBe(401);
  });

  it("stops the access token at logout", async () => {
    const { body } = await signInGuest("guest@example.com");
    await post("/auth/logout", { refreshToken: body.refreshToken });
    const res = await request(app)
      .get("/api/guests/me")
      .set(bearer(body.accessToken));
    expect(res.status).toBe(401);
  });
});

describe("Staff", () => {
  it("needs both the password and the emailed code", async () => {
    await createStaff("accountant");
    const wrong = await post("/auth/staff/login", {
      email: "accountant@example.com",
      password: "wrong-password",
    });
    const unknown = await post("/auth/staff/login", {
      email: "nobody@example.com",
      password: PASSWORD,
    });
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(wrong.body).toEqual(unknown.body);

    const login = await post("/auth/staff/login", {
      email: "accountant@example.com",
      password: PASSWORD,
    });
    expect(login.status).toBe(200);
    expect(login.body.accessToken).toBeUndefined();
    const asAccess = await request(app)
      .get("/api/staff/me")
      .set(bearer(login.body.challengeToken));
    expect(asAccess.status).toBe(401);

    const verified = await post("/auth/staff/verify", {
      challengeToken: login.body.challengeToken,
      code: lastCode(),
    });
    expect(verified.status).toBe(200);
    expect(verified.body.staff.permissions).toEqual([
      "refunds:approve",
      "payments:view",
    ]);
    expect(JSON.stringify(verified.body)).not.toContain("passwordHash");
  });

  it("lets only a system admin invite, and the member joins by link", async () => {
    await createStaff("system_admin");
    await createStaff("content_manager");
    const admin = (await signInStaff("system_admin")).body.accessToken;
    const content = (await signInStaff("content_manager")).body.accessToken;
    const invite = {
      name: "Nour Adel",
      email: "nour@example.com",
      role: "bookings_manager",
    };
    expect((await post("/staff", invite)).status).toBe(401);
    expect((await post("/staff", invite, content)).status).toBe(403);
    const created = await post("/staff", invite, admin);
    expect(created.status).toBe(201);
    expect(created.body.status).toBe("invited");
    expect((await post("/staff", invite, admin)).status).toBe(409);

    const token = email.sendStaffInvite.mock.lastCall![2];
    const accept = { token, password: PASSWORD };
    expect((await post("/auth/staff/set-password", accept)).status).toBe(200);
    expect((await post("/auth/staff/set-password", accept)).status).toBe(400);
  });

  it("signs a disabled member out and protects the admin's own access", async () => {
    const adminAccount = await createStaff("system_admin");
    const member = await createStaff("accountant");
    const admin = (await signInStaff("system_admin")).body.accessToken;
    const token = (await signInStaff("accountant")).body.accessToken;

    const disabled = await request(app)
      .patch(`/api/staff/${member.id}`)
      .set(bearer(admin))
      .send({ status: "disabled" });
    expect(disabled.status).toBe(200);
    const res = await request(app).get("/api/staff/me").set(bearer(token));
    expect(res.status).toBe(401);

    const own = await request(app)
      .patch(`/api/staff/${adminAccount.id}`)
      .set(bearer(admin))
      .send({ role: "accountant" });
    expect(own.status).toBe(400);
  });

  it("answers a forgotten password the same way for any email", async () => {
    await createStaff("accountant");
    const known = await post("/auth/staff/forgot-password", {
      email: "accountant@example.com",
    });
    const unknown = await post("/auth/staff/forgot-password", {
      email: "nobody@example.com",
    });
    expect(known.body).toEqual(unknown.body);
    await vi.waitFor(() =>
      expect(email.sendPasswordReset).toHaveBeenCalledTimes(1),
    );
  });
});

describe("Existing routes", () => {
  const apartment = {
    longitude: 31,
    latitude: 30,
    area: 120,
    guestCapacity: 4,
    baths: 2,
    bedrooms: 3,
    price: 250,
    details: { title: "Olive Suite", address: "New Cairo" },
  };

  it("keeps browsing open and editing for permitted staff only", async () => {
    await createStaff("accountant");
    await createStaff("content_manager");
    const accountant = (await signInStaff("accountant")).body.accessToken;
    const content = (await signInStaff("content_manager")).body.accessToken;
    const guest = (await signInGuest("guest@example.com")).body.accessToken;

    expect((await post("/apartments", apartment)).status).toBe(401);
    expect((await post("/apartments", apartment, guest)).status).toBe(403);
    expect((await post("/apartments", apartment, accountant)).status).toBe(403);
    const created = await post("/apartments", apartment, content);
    expect(created.status).toBe(201);

    const id = created.body.apartment._id;
    const path = `/api/apartments/${id}`;
    expect((await request(app).get(path)).status).toBe(200);
    expect((await request(app).put(path).send({ price: 1 })).status).toBe(401);
    expect((await request(app).delete(path)).status).toBe(401);
    expect(await ApartmentsModel.countDocuments()).toBe(1);
    expect((await post("/preferences/onboarding", {})).status).toBe(401);
    expect(
      (await request(app).delete(`/api/preferences/onboarding/${id}`)).status,
    ).toBe(401);
  });

  it("limits sign-in attempts from one address", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 51; i += 1) {
      statuses.push((await post("/auth/guest/verify", {})).status);
    }
    expect(statuses.slice(0, 50).every((s) => s === 400)).toBe(true);
    expect(statuses[50]).toBe(429);
  });
});
