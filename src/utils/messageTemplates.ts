import {
  MESSAGE_KEYS,
  MessageKey,
  Text,
  Variable,
  messageDefault,
} from "../config/messages";
import { find, findById } from "../db/queries";
import MessageTemplatesTable, {
  MessageTemplate,
} from "../models/messageTemplates.model";
import { LocalText } from "./locale";

const mergeText = (original: Text, changed?: LocalText | null): Text => ({
  ...original,
  ...Object.fromEntries(
    Object.entries(changed ?? {}).filter((entry): entry is [string, string] =>
      Boolean(entry[1]),
    ),
  ),
});

const merge = (key: MessageKey, saved?: MessageTemplate | null) => {
  const { app, email, variables, group } = messageDefault(key);
  return {
    key,
    group,
    variables,
    app: app
      ? {
          on: saved?.app?.on ?? app.on,
          title: mergeText(app.title, saved?.app?.title),
          body: mergeText(app.body, saved?.app?.body),
        }
      : null,
    email: email
      ? {
          on: saved?.email?.on ?? email.on,
          subject: mergeText(email.subject, saved?.email?.subject),
          body: mergeText(email.body, saved?.email?.body),
        }
      : null,
  };
};

export type Message = ReturnType<typeof merge>;

export const getMessage = async (key: MessageKey) =>
  merge(key, await findById(MessageTemplatesTable, key));

export const getMessages = async () => {
  const saved = await find(MessageTemplatesTable);
  return MESSAGE_KEYS.map((key) =>
    merge(
      key,
      saved.find(({ _id }) => _id === key),
    ),
  );
};

export type Values = Partial<Record<Variable, string>>;

export const fill = (text: string, values: Values) =>
  text.replace(
    /\{([^{}]+)\}/g,
    (match, name: string) => values[name as Variable] ?? match,
  );

export const usedVariables = (text: string) =>
  [...text.matchAll(/\{([^{}]+)\}/g)].map(([, name]) => name);
