import dotenv from "dotenv";
dotenv.config({ quiet: true });

const jwtSecret = process.env.JWT_SECRET || "";
if (!jwtSecret) {
  throw new Error("JWT_SECRET must be set. See .env.example.");
}

export const config = {
  port: process.env.PORT || 3000,
  dbUri: process.env.DB_URI || "mongodb://localhost:27017/myapp",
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
  staffPasswordUrl:
    process.env.STAFF_PASSWORD_URL || "http://localhost:5173/set-password",
};
