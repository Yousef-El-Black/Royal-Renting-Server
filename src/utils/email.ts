import nodemailer from "nodemailer";
import { config } from "../config";
import { getContent } from "./content";
import { HttpError } from "./httpError";
import { fill, getMessage } from "./messageTemplates";
import { Language, commonLanguage } from "./locale";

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

// The dashboard sets the name. The address must belong to the mail account.
const senderAddress =
  config.emailFrom.match(/<([^<>]+)>/)?.[1] ?? config.emailFrom;

export const sendEmail = async (to: string, subject: string, text: string) => {
  if (!transport) {
    if (config.isProduction) {
      console.error("SMTP_HOST is not set, so the email was not sent");
      throw new HttpError(502, "Could not send the email. Please try again");
    }
    console.log(`[email to ${to}] ${subject}\n${text}`);
    return;
  }
  try {
    const { senderName, replyTo } = await getContent("messaging");
    await transport.sendMail({
      from: { name: senderName, address: senderAddress },
      ...(replyTo && { replyTo }),
      to,
      subject,
      text,
    });
  } catch (err) {
    console.error("Failed to send email:", err);
    throw new HttpError(502, "Could not send the email. Please try again");
  }
};

export const sendSignInCode = async (
  to: string,
  code: string,
  language: Language,
) => {
  const { email } = await getMessage("sign_in_code");
  const { subject, body } = email!;
  const used = commonLanguage(language, subject, body);
  const values = { Code: code };
  await sendEmail(to, fill(subject[used], values), fill(body[used], values));
};

export const passwordLink = (token: string) => {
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
