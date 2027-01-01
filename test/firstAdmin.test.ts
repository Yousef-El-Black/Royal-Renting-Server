import { beforeEach, describe, expect, it, vi } from "vitest";
import { config } from "../src/config";
import { count, create, findOne, update } from "../src/db/queries";
import StaffTable from "../src/models/staff.model";
import { sendStaffInvite } from "../src/utils/email";
import { inviteFirstAdmin } from "../src/utils/firstAdmin";
import { clearTables } from "./helpers";

vi.mock("../src/utils/email", () => ({ sendStaffInvite: vi.fn() }));
const send = vi.mocked(sendStaffInvite);
const email = "first@example.com";

beforeEach(async () => {
  await clearTables();
  send.mockReset();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  config.firstAdmin = { email, name: "محمود" };
});

describe("First admin from ADMIN_EMAIL", () => {
  it("is invited once, however often the server starts", async () => {
    await inviteFirstAdmin();
    await inviteFirstAdmin();
    expect(send).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledWith(email, "محمود", expect.any(String));
    expect(await findOne(StaffTable, { email })).toMatchObject({
      name: "محمود",
      role: "system_admin",
      status: "invited",
      passwordHash: null,
    });
  });

  it("gets a new link after a failed email or an expired one", async () => {
    send.mockRejectedValueOnce(new Error("no mail"));
    await inviteFirstAdmin();
    await inviteFirstAdmin();
    expect(send).toHaveBeenCalledTimes(2);
    await update(
      StaffTable,
      { email },
      { passwordTokenExpiresAt: new Date(Date.now() - 1000) },
    );
    await inviteFirstAdmin();
    expect(send).toHaveBeenCalledTimes(3);
    expect(await count(StaffTable)).toBe(1);
  });

  it("is ignored when an admin has joined, or without a valid email", async () => {
    config.firstAdmin.email = "not an email";
    await inviteFirstAdmin();
    config.firstAdmin.email = "";
    await inviteFirstAdmin();
    expect(await count(StaffTable)).toBe(0);

    await create(StaffTable, {
      name: "Admin",
      email: "admin@example.com",
      role: "system_admin",
      status: "active",
    });
    config.firstAdmin.email = email;
    await inviteFirstAdmin();
    expect(send).not.toHaveBeenCalled();
    expect(await count(StaffTable)).toBe(1);
  });
});
