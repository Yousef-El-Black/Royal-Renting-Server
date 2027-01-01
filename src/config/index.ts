import dotenv from "dotenv";
dotenv.config({ quiet: true });

const jwtSecret = process.env.JWT_SECRET || "";
if (!jwtSecret) {
  throw new Error("JWT_SECRET must be set. See .env.example.");
}

export const config = {
  port: process.env.PORT || 3000,
  // MySQL or MariaDB. Hostinger fills these in when it creates the database.
  database: {
    // "localhost" can mean an IPv6 address, which Hostinger's MySQL refuses.
    host: (process.env.DB_HOST || "127.0.0.1").replace(
      /^localhost$/,
      "127.0.0.1",
    ),
    port: Number(process.env.DB_PORT) || 3306,
    database: process.env.DB_NAME || "royal_renting",
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
  },
  jwtSecret,
  // Encrypts ID documents. Without it, guests can't upload them.
  dataEncryptionKey: process.env.DATA_ENCRYPTION_KEY || "",
  trustProxyHops: Number(process.env.TRUST_PROXY_HOPS ?? 1),
  isProduction: process.env.NODE_ENV === "production",
  smtp: {
    host: process.env.SMTP_HOST || "",
    port: Number(process.env.SMTP_PORT) || 587,
    user: process.env.SMTP_USER || "",
    pass: process.env.SMTP_PASS || "",
  },
  emailFrom: process.env.EMAIL_FROM || "Royal Rent <no-reply@localhost>",
  // Invited by email when the server starts, while there is no admin yet.
  firstAdmin: {
    email: (process.env.ADMIN_EMAIL || "").trim().toLowerCase(),
    name: (process.env.ADMIN_NAME || "").trim().slice(0, 100) || "System admin",
  },
  // The published dashboard, unless the environment names another one.
  staffPasswordUrl:
    process.env.STAFF_PASSWORD_URL ||
    "https://royal-renting-dashboard.vercel.app/set-password",
};

// A missing setting only shows later, as a failed sign-in or a broken link.
export const warnAboutSettings = () => {
  if (!config.isProduction) return;
  if (!process.env.DB_NAME) console.warn("DB_NAME is not set");
  if (!config.smtp.host) {
    console.warn("SMTP_HOST is not set, so nobody can receive a sign-in code");
  }
};
