import { Request, Response } from "express";
import { z } from "zod";
import { change, remove, upsert } from "../db/queries";
import { MESSAGE_KEYS, MessageKey, messageDefault } from "../config/messages";
import MessageTemplatesTable from "../models/messageTemplates.model";
import { sendEmail } from "../utils/email";
import { HttpError } from "../utils/httpError";
import {
  fill,
  getMessage,
  getMessages,
  usedVariables,
} from "../utils/messageTemplates";
import { formatDay, formatMoment, formatMoney } from "../utils/format";
import {
  Language,
  checkLanguages,
  commonLanguage,
  languageCode,
} from "../utils/locale";
import { addDays, todayInCairo } from "../utils/pricing";

const text = (max: number) =>
  z
    .object({
      ar: z.string().trim().min(1).max(max),
      en: z.string().trim().min(1).max(max),
    })
    .partial()
    // Any other language. Empty removes it, and guests get English.
    .catchall(z.string().trim().max(max))
    .superRefine(checkLanguages);

const readKey = (req: Request): MessageKey => {
  const key = MESSAGE_KEYS.find((item) => item === req.params.key);
  if (!key) throw new HttpError(404, "Message not found");
  return key;
};

// Get Messages Controller
export const getMessagesController = async (_req: Request, res: Response) => {
  res.json(await getMessages());
};

export const updateMessageBody = z
  .object({
    app: z
      .object({ on: z.boolean(), title: text(150), body: text(500) })
      .partial(),
    email: z
      .object({ on: z.boolean(), subject: text(200), body: text(5000) })
      .partial(),
  })
  .partial();

const merge = (
  saved: Record<string, unknown> | null,
  changes: Record<string, unknown> = {},
) => ({
  ...saved,
  ...Object.fromEntries(
    Object.entries(changes).map(([field, value]) => [
      field,
      typeof value === "object"
        ? { ...(saved?.[field] as object | undefined), ...value }
        : value,
    ]),
  ),
});

// Update Message Controller
export const updateMessageController = async (req: Request, res: Response) => {
  const key = readKey(req);
  const input = updateMessageBody.parse(req.body);
  const { app, email, variables } = messageDefault(key);
  if ((input.app && !app) || (input.email && !email)) {
    throw new HttpError(400, "This message isn't sent this way");
  }
  if (key === "sign_in_code" && input.email?.on === false) {
    throw new HttpError(409, "Guests can't sign in without this email");
  }
  for (const fields of Object.values(input)) {
    for (const [field, value] of Object.entries(fields)) {
      if (typeof value === "boolean") {
        continue;
      }
      for (const words of Object.values(value as Record<string, string>)) {
        const unknown = usedVariables(words).find(
          (name) => !(variables as readonly string[]).includes(name),
        );
        if (unknown) {
          throw new HttpError(
            400,
            `{${unknown}} can't be used in this message`,
            {
              variables,
            },
          );
        }
        if (
          key === "sign_in_code" &&
          field === "body" &&
          words &&
          !words.includes("{Code}")
        ) {
          throw new HttpError(400, "The message must include {Code}");
        }
      }
    }
  }
  await upsert(MessageTemplatesTable, { _id: key }, {});
  // Only what was sent changes, one language at a time.
  await change(MessageTemplatesTable, { _id: key }, (saved) => ({
    app: saved.app || input.app ? merge(saved.app, input.app) : null,
    email: saved.email || input.email ? merge(saved.email, input.email) : null,
  }));
  res.json(await getMessage(key));
};

// Restore Message Controller (back to the original words)
export const resetMessageController = async (req: Request, res: Response) => {
  const key = readKey(req);
  await remove(MessageTemplatesTable, { _id: key });
  res.json(await getMessage(key));
};

const sample = (language: Language) => {
  const checkIn = addDays(todayInCairo(), 7);
  const checkOut = addDays(checkIn, 3);
  const at = new Date(Date.now() + 86_400_000);
  const arabic = language === "ar";
  return {
    "Guest name": arabic ? "أحمد حسين" : "Ahmed Hussein",
    "Booking no.": "RR-10001",
    Apartment: arabic ? "جناح أوليف" : "Olive Suite",
    Car: arabic ? "مرسيدس S-Class" : "Mercedes S-Class",
    "Check-in date": formatDay(checkIn, language),
    "Check-in time": arabic ? "٢:٠٠ م" : "2:00 pm",
    "Check-out date": formatDay(checkOut, language),
    "Check-out time": arabic ? "١٢:٠٠ م" : "12:00 pm",
    "Pick-up time": formatMoment(at, language),
    "Drop-off time": formatMoment(at, language),
    Driver: arabic ? "كريم محمود" : "Karim Mahmoud",
    Amount: formatMoney(11_700, language),
    Reason: arabic ? "سبب للتجربة" : "Example reason",
    "Pay until": formatMoment(at, language),
    Code: "0000",
  };
};

export const testMessageBody = z.object({
  language: languageCode.default("en"),
});

// Send a Test to My Email Controller
export const testMessageController = async (req: Request, res: Response) => {
  const { language } = testMessageBody.parse(req.body ?? {});
  const { email } = await getMessage(readKey(req));
  if (!email) throw new HttpError(400, "This message isn't sent by email");
  const used = commonLanguage(language, email.subject, email.body);
  const values = sample(used);
  await sendEmail(
    req.staff!.email,
    fill(email.subject[used], values),
    fill(email.body[used], values),
  );
  res.json({ message: "Test sent" });
};
