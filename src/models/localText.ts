import { Schema } from "mongoose";
import { LocalText } from "../utils/locale";

// { ar, en } and any other language. The request's schema checks what is in it.
export const localTextField = { type: Schema.Types.Mixed } as unknown as {
  type: typeof LocalTextType;
};
declare const LocalTextType: new () => LocalText;
