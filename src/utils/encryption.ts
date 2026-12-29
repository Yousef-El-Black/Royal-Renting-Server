import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "crypto";
import { config } from "../config";
import { HttpError } from "./httpError";

const IV_BYTES = 12;
const TAG_BYTES = 16;

export const canEncrypt = () => Boolean(config.dataEncryptionKey);

const key = () => {
  if (!canEncrypt()) {
    throw new HttpError(503, "ID documents aren't set up on the server yet");
  }
  return createHash("sha256").update(config.dataEncryptionKey).digest();
};

// AES-256-GCM. "context" ties the data to its owner, so a photo copied to
// another record can't be opened there.
export const encrypt = (data: Buffer, context: string) => {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(context));
  const body = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
};

export const decrypt = (data: Buffer, context: string) => {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key(),
    data.subarray(0, IV_BYTES),
  );
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(data.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
  return Buffer.concat([
    decipher.update(data.subarray(IV_BYTES + TAG_BYTES)),
    decipher.final(),
  ]);
};
