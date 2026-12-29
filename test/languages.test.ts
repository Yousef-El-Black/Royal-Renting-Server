import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import app from "../src/app";
import { CONTENT } from "../src/config/content";
import BookingsModel from "../src/models/bookings.model";
import GuestsModel from "../src/models/guests.model";
import NotificationsModel from "../src/models/notifications.model";
import StaffModel from "../src/models/staff.model";
import { sendDueNotifications } from "../src/utils/dueNotifications";
import { addDays, todayInCairo } from "../src/utils/pricing";
import { startSession } from "../src/utils/sessions";

let mongo: MongoMemoryServer;
let admin: string;
let guest: string;
let guestId: string;

const call = (
  method: "get" | "post" | "put" | "patch",
  path: string,
  {
    as = admin,
    body,
    locale,
  }: { as?: string; body?: object; locale?: string } = {},
) => {
  const req = request(app)[method](`/api${path}`);
  if (as) req.set("Authorization", `Bearer ${as}`);
  if (locale) req.set("X-Locale", locale);
  return body ? req.send(body) : req;
};

const offer = (languages: Record<string, boolean>) =>
  call("put", "/content/manage/settings", {
    body: { ...CONTENT.settings.original, languages },
  });

const apartmentBody = {
  longitude: 31.4,
  latitude: 30,
  area: 100,
  guestCapacity: 4,
  baths: 1,
  bedrooms: 1,
  price: 1000,
  details: [
    { lang: "ar", title: "جناح أوليف", address: "عمارة ٣١" },
    { lang: "en", title: "Olive Suite" },
    { lang: "fr", title: "Suite Olive" },
  ],
};
const addApartment = async (body: object = apartmentBody) =>
  (await call("post", "/apartments", { body })).body.apartment._id as string;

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
  await Promise.all(
    Object.values(mongoose.models).map((m) => m.deleteMany({})),
  );
  const staff = await StaffModel.create({
    name: "Admin",
    email: "admin@example.com",
    role: "system_admin",
    status: "active",
    passwordHash: "x",
  });
  admin = (await startSession("staff", staff._id, 864000)).accessToken;
  const account = await GuestsModel.create({
    email: "g@example.com",
    fullName: "Camille",
    offersOptIn: true,
  });
  guestId = account.id;
  guest = (await startSession("guest", account._id, 864000)).accessToken;
  await offer({ ar: true, en: true, fr: true, ur: true, de: false });
});

describe("More languages", () => {
  it("lists the languages the app offers", async () => {
    const { body } = await call("get", "/languages");
    expect(body).toMatchObject([
      { code: "ar", direction: "rtl" },
      { code: "en", direction: "ltr" },
      { code: "fr", name: "français", englishName: "French", direction: "ltr" },
      { code: "ur", direction: "rtl" },
    ]);
  });

  it("refuses codes that aren't languages", async () => {
    expect((await offer({ ar: true, qq: true })).status).toBe(400);
    const area = await call("post", "/areas", {
      body: {
        name: { ar: "أ", en: "A", french: "A" },
        city: { ar: "ق", en: "Cairo" },
      },
    });
    expect(area.status).toBe(400);
    expect(area.body.errors[0].field).toBe("name.french");
  });

  it("answers in the added language, and in English without a translation", async () => {
    await call("post", "/areas", {
      body: {
        name: { ar: "الزمالك", en: "Zamalek", fr: "Île de Zamalek" },
        city: { ar: "القاهرة", en: "Cairo" },
      },
    });
    const first = async (locale: string) =>
      (await call("get", "/areas", { locale })).body[0];
    expect(await first("fr-FR")).toMatchObject({
      name: "Île de Zamalek",
      city: "Cairo",
    });
    expect((await first("ar")).name).toBe("الزمالك");
    // Known but turned off, and not a language at all.
    expect((await first("de")).name).toBe("Zamalek");
    expect((await first("whatever")).name).toBe("Zamalek");
  });

  it("shows and finds apartments in the added language", async () => {
    const id = await addApartment();
    const title = async (locale: string) =>
      (await call("get", `/apartments/${id}`, { locale })).body.title;
    expect(await title("fr")).toBe("Suite Olive");
    expect(await title("ur")).toBe("Olive Suite");
    const area = await call("post", "/areas", {
      body: {
        name: { ar: "أ", en: "A", fr: "Quartier" },
        city: { ar: "ق", en: "Cairo" },
      },
    });
    await call("put", `/apartments/${id}`, { body: { areaId: area.body._id } });
    const found = await call("get", "/apartments/search?q=quartier");
    expect(found.body.total).toBe(1);
  });

  it("never saves one language over another", async () => {
    const id = await addApartment();
    // German is off in the app, but staff can already prepare it.
    await call("put", `/apartments/${id}`, {
      locale: "de",
      body: { details: { title: "Olivensuite" } },
    });
    const { body } = await call("get", `/apartments/manage/${id}`);
    const titles = Object.fromEntries(
      body.details.map((item: { lang: string; title: string }) => [
        item.lang,
        item.title,
      ]),
    );
    expect(titles).toEqual({
      ar: "جناح أوليف",
      en: "Olive Suite",
      fr: "Suite Olive",
      de: "Olivensuite",
    });
  });

  it("keeps the guest's language only when the app offers it", async () => {
    const save = (language: string) =>
      call("patch", "/guests/me", { as: guest, body: { language } });
    expect((await save("fr")).body.language).toBe("fr");
    expect((await save("de")).status).toBe(400);
    expect((await save("xx")).status).toBe(400);
  });

  it("writes messages in the guest's language, or wholly in English", async () => {
    await GuestsModel.updateOne({ _id: guestId }, { language: "fr" });
    const apartmentId = await addApartment();
    const book = async (from: number) => {
      const checkIn = addDays(todayInCairo(), from);
      const { body } = await call("post", "/bookings", {
        as: guest,
        locale: "fr",
        body: {
          apartmentId,
          checkIn,
          checkOut: addDays(checkIn, 2),
          adults: 1,
        },
      });
      expect(body.apartment.title).toBe("Suite Olive");
      await call("post", `/bookings/manage/${body._id}/confirm-payment`, {
        body: { method: "cash" },
      });
      return NotificationsModel.findOne({
        eventId: { $regex: `^booking_confirmed:${body._id}` },
      });
    };
    const english = await book(10);
    expect(english!.title).toBe("Your booking is confirmed");
    expect(english!.body).toContain("Olive Suite");

    const changed = await call(
      "patch",
      "/notifications/messages/booking_confirmed",
      {
        body: {
          app: {
            title: { fr: "Réservation confirmée" },
            body: { fr: "{Apartment} · {Check-in date}" },
          },
        },
      },
    );
    expect(changed.body.app.title).toMatchObject({
      en: "Your booking is confirmed",
      fr: "Réservation confirmée",
    });
    const french = await book(20);
    expect(french!.title).toBe("Réservation confirmée");
    expect(french!.body).toContain("Suite Olive");
    // Its email has no French text yet, so all of it is English.
    expect(french!.email!.body).toContain("Hello Camille");
    const saved = await BookingsModel.findOne().lean();
    expect(saved!.apartmentTitle).toMatchObject({ fr: "Suite Olive" });
  });

  it("sends a written notification to the right guests", async () => {
    const add = (name: string, language: string) =>
      GuestsModel.create({
        email: `${name}@example.com`,
        language,
        offersOptIn: true,
      });
    await add("arabic", "ar");
    await add("french", "fr");
    await add("urdu", "ur");
    const reach = async (language: string) =>
      (
        await call(
          "get",
          `/notifications/audience?audience=offers&language=${language}`,
        )
      ).body.guests;
    // The guest of every test uses English.
    expect(await reach("ar")).toBe(1);
    expect(await reach("fr")).toBe(1);
    expect(await reach("en")).toBe(3);
    expect(await reach("both")).toBe(4);
    const sent = await call("post", "/notifications/campaigns", {
      body: {
        title: { en: "Hello", fr: "Bonjour" },
        body: { en: "Book now", fr: "Réservez" },
        audience: "offers",
      },
    });
    expect(sent.status).toBe(201);
    await sendDueNotifications();
    const titles = (await NotificationsModel.find()).map(({ title }) => title);
    expect(titles.sort()).toEqual(["Bonjour", "Hello", "Hello"]);
    const half = await call("post", "/notifications/campaigns", {
      body: {
        title: { en: "A", fr: "B" },
        body: { en: "A" },
        audience: "offers",
      },
    });
    expect(half.status).toBe(400);
  });

  it("translates the app's texts and keeps the translation on import", async () => {
    const send = (en: string) =>
      call("post", "/content/texts/import", {
        body: {
          texts: [
            { key: "a.b", section: "home", name: "Hi", ar: "أهلا {name}", en },
          ],
        },
      });
    await send("Hi {name}");
    const untranslated = async () =>
      (await call("get", "/content/texts/manage?tab=untranslated")).body.total;
    expect(await untranslated()).toBe(1);
    const edit = (words: object) =>
      call("patch", "/content/texts/manage/a.b", { body: words });
    expect((await edit({ fr: "Salut" })).status).toBe(400);
    await edit({ fr: "Salut {name}", ur: "سلام {name}" });
    expect(await untranslated()).toBe(0);
    await call("post", "/content/texts/publish");
    await send("Hello {name}");
    const read = async (locale: string) =>
      (await call("get", "/content/texts", { locale })).body["a.b"];
    expect(await read("fr")).toBe("Salut {name}");
    expect(await read("en")).toBe("Hello {name}");
  });

  it("doesn't ask guests to accept the policies again for a translation", async () => {
    const original = CONTENT.policies.original;
    const publish = async (change: (title: object) => object) => {
      const [first, ...rest] = original.items;
      await call("put", "/content/manage/policies", {
        body: {
          ...original,
          items: [{ ...first, title: change(first.title) }, ...rest],
        },
      });
      return (await call("post", "/content/manage/policies/publish")).body
        .version;
    };
    const translated = await publish((title) => ({ ...title, fr: "Paiement" }));
    expect(translated).toBe(1);
    const content = await call("get", "/content", { locale: "fr" });
    expect(content.body.policies.items[0].title).toBe("Paiement");
    expect(content.body.policies.items[1].title).toBe("Check-in and check-out");
    const changed = await publish((title) => ({ ...title, en: "Paying" }));
    expect(changed).toBe(2);
  });
});
