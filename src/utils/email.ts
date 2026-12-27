import nodemailer from "nodemailer";
import { config } from "../config";
import { HttpError } from "./httpError";

type Language = "ar" | "en";

const transport = config.smtp.host
  ? nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: config.smtp.user
        ? { user: config.smtp.user, pass: config.smtp.pass }
        : undefined,
    })
  : null;

const sendEmail = async (to: string, subject: string, text: string) => {
  if (!transport) {
    if (config.isProduction) {
      console.error("SMTP_HOST is not set, so the email was not sent");
      throw new HttpError(502, "Could not send the email. Please try again");
    }
    console.log(`[email to ${to}] ${subject}\n${text}`);
    return;
  }
  try {
    await transport.sendMail({ from: config.emailFrom, to, subject, text });
  } catch (err) {
    console.error("Failed to send email:", err);
    throw new HttpError(502, "Could not send the email. Please try again");
  }
};

export const sendSignInCode = (to: string, code: string, language: Language) =>
  language === "ar"
    ? sendEmail(
        to,
        "كود الدخول إلى رويال رينت",
        `كود الدخول الخاص بك هو: ${code}\nالكود صالح لمدة 10 دقائق. إذا لم تطلب هذا الكود، تجاهل هذه الرسالة.`,
      )
    : sendEmail(
        to,
        "Your Royal Rent sign-in code",
        `Your sign-in code is: ${code}\nIt is valid for 10 minutes. If you did not request it, ignore this email.`,
      );

const passwordLink = (token: string) => {
  const url = new URL(config.staffPasswordUrl);
  url.searchParams.set("token", token);
  return url.toString();
};

export const sendStaffInvite = (to: string, name: string, token: string) =>
  sendEmail(
    to,
    "You are invited to the Royal Rent dashboard",
    `Hello ${name},\nChoose your password to join the dashboard. The link is valid for 7 days:\n${passwordLink(token)}`,
  );

export const sendPasswordReset = (to: string, name: string, token: string) =>
  sendEmail(
    to,
    "Reset your Royal Rent dashboard password",
    `Hello ${name},\nUse this link within 1 hour to choose a new password:\n${passwordLink(token)}\nIf you did not ask for it, ignore this email.`,
  );
