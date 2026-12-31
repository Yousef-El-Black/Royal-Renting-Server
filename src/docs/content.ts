import {
  importAppTextsBody,
  manageAppTextsQuery,
  restoreAppTextsBody,
  updateAppTextBody,
} from "../controllers/appTexts.controller";
import {
  campaignBody,
  countAudienceQuery,
  getCampaignsQuery,
} from "../controllers/campaigns.controller";
import {
  testMessageBody,
  updateMessageBody,
} from "../controllers/messages.controller";
import {
  getMyNotificationsQuery,
  readNotificationsBody,
} from "../controllers/notifications.controller";
import { getPaymentsQuery } from "../controllers/payments.controller";
import { updateOnboardingBody } from "../controllers/preferences.controller";
import { recordVisitBody } from "../controllers/reports.controller";
import { CONTENT, CONTENT_KEYS, ContentKey } from "../config/content";
import { MESSAGE_KEYS } from "../config/messages";
import { periodQuery } from "../utils/periods";
import { Endpoint, ID, Section } from "./types";

const edit: ["content:edit"] = ["content:edit"];
const page: ["content:edit", "settings:manage"] = [
  "content:edit",
  "settings:manage",
];
const settings: ["settings:manage"] = ["settings:manage"];
const money: ["payments:view"] = ["payments:view"];
const either: ["bookings:manage", "payments:view"] = [
  "bookings:manage",
  "payments:view",
];

const KEY = {
  key: `One of ${CONTENT_KEYS.map((key) => `\`${key}\``).join(", ")}`,
};
const MESSAGE_KEY = {
  key: `One of ${MESSAGE_KEYS.map((key) => `\`${key}\``).join(", ")}`,
};
const DRAFT =
  "`content`, `published`, `hasDraft`, and who saved and published it";
const TRANSLATIONS =
  "Texts take `ar`, `en` and any other language by its code. ";

const period = {
  query: periodQuery,
  fields: {
    period: "`month` when left out. `custom` needs `from` and `to`",
    to: "The last day, included",
  },
  example: { period: "custom", from: "2026-12-01", to: "2026-12-31" },
};

const PAGES: Record<ContentKey, string> = {
  home: "Save the home screen",
  welcome: "Save the welcome screens",
  emptyScreens: "Save the empty screens",
  search: "Save the search filters",
  houseRules: "Save the house rules",
  faq: "Save the questions and answers",
  policies: "Save the policies",
  identity: "Save the logo, colours and splash screen",
  settings: "Save the app settings and languages",
  messaging: "Save the email sender and WhatsApp message",
};

const PAGE_FIELDS: Partial<Record<ContentKey, Record<string, string>>> = {
  settings: {
    languages:
      'The languages of the app. Add one by its two-letter code, as in `"fr": true`',
  },
  policies: {
    askToAcceptAgain: "Guests accept again when the published text changes",
  },
};

// Every page has its own fields, so each is described by itself.
const savePage = (key: ContentKey): Endpoint => ({
  method: "put",
  path: `/content/manage/${key}`,
  title: PAGES[key],
  access: key === "settings" ? settings : edit,
  description: `Send the whole page. ${
    key === "settings" || key === "messaging"
      ? "It is live at once."
      : "It is saved as a draft until you publish it."
  }`,
  body: CONTENT[key].schema,
  fields: PAGE_FIELDS[key],
  example: (key === "settings"
    ? {
        ...CONTENT.settings.original,
        languages: { ar: true, en: true, fr: true },
      }
    : CONTENT[key].original) as unknown as Record<string, unknown>,
  returns: DRAFT,
});

export const contentSections: Section[] = [
  {
    name: "Server",
    endpoints: [
      {
        method: "get",
        path: "/health",
        title: "Check that the server works",
        access: "public",
        returns: "`database`: `connected`",
        errors: { 503: "The server can't reach its database" },
      },
    ],
  },
  {
    name: "Languages",
    description:
      "The app starts with Arabic and English. Turn on more in `languages` with `PUT /api/content/manage/settings`, then add their texts next to `ar` and `en` wherever staff write a text. A text without a translation shows in English.",
    endpoints: [
      {
        method: "get",
        path: "/languages",
        title: "Languages the app offers",
        access: "public",
        returns:
          "A list with each `code`, `name` in its own language, `englishName` and `direction`: `ltr` or `rtl`",
      },
    ],
  },
  {
    name: "App content",
    endpoints: [
      {
        method: "get",
        path: "/content",
        title: "Everything the app needs when it opens",
        access: "public",
        returns:
          "`home`, `welcome`, `emptyScreens`, `search`, `houseRules`, `faq`, `policies`, `identity`, `settings` and `whatsappMessage`",
        localized: true,
      },
      {
        method: "get",
        path: "/content/texts",
        title: "Every word of the app",
        access: "public",
        returns: "An object with each key and its text",
        localized: true,
      },
      {
        method: "get",
        path: "/content/manage/:key",
        title: "One page for the dashboard",
        access: page,
        params: KEY,
        returns: DRAFT,
      },
      ...CONTENT_KEYS.map(savePage),
      {
        method: "post",
        path: "/content/manage/:key/publish",
        title: "Publish a draft",
        access: page,
        params: KEY,
        returns: DRAFT,
        errors: { 409: "There is nothing to publish" },
      },
      {
        method: "delete",
        path: "/content/manage/:key/draft",
        title: "Drop a draft",
        access: page,
        params: KEY,
        returns: DRAFT,
      },
      {
        method: "get",
        path: "/content/manage/:key/original",
        title: "The original content of a page",
        access: page,
        params: KEY,
        returns: "The content, to save again if you want it back",
      },
      {
        method: "get",
        path: "/content/rule-values",
        title: "Values that texts can use",
        access: edit,
        returns:
          "Each `token`, such as `checkInTime`, and what it shows in every language",
      },
    ],
  },
  {
    name: "The app's texts",
    endpoints: [
      {
        method: "post",
        path: "/content/texts/import",
        title: "Load the list from the app's code",
        access: settings,
        description: `${TRANSLATIONS}Texts that staff changed are kept.`,
        body: importAppTextsBody,
        example: {
          texts: [
            {
              key: "booking.book",
              section: "booking",
              name: "Book button",
              place: "Apartment page",
              ar: "احجز الآن",
              en: "Book now",
              fr: "Réserver",
            },
          ],
        },
        returns: "How many were `added` and `updated`",
      },
      {
        method: "get",
        path: "/content/texts/manage",
        title: "List and search the texts",
        access: edit,
        query: manageAppTextsQuery,
        fields: {
          tab: "`untranslated` lists texts that miss one of the app's languages",
          q: "Text in the key, the name or the words",
        },
        example: { tab: "untranslated", page: 1 },
        returns:
          "`sections`, `waitingToPublish`, `total`, `page`, `pages` and `texts`",
      },
      {
        method: "patch",
        path: "/content/texts/manage/:key",
        title: "Change a text",
        access: edit,
        description: `${TRANSLATIONS}Send only the languages that change. It is saved as a draft. Keep variables such as \`{name}\` in the text.`,
        params: { key: "The key of the text, such as `booking.book`" },
        body: updateAppTextBody,
        example: { en: "Book it", fr: "Réserver" },
        returns: "The text",
        errors: { 400: "A variable is missing, or a code isn't a language" },
      },
      {
        method: "post",
        path: "/content/texts/publish",
        title: "Publish every edited text",
        access: edit,
        returns: "How many were `published`",
      },
      {
        method: "post",
        path: "/content/texts/restore",
        title: "Go back to the original words",
        access: edit,
        description:
          "Saved as drafts. Languages that the app's own list doesn't have are kept.",
        body: restoreAppTextsBody,
        example: { keys: ["booking.book"] },
        returns: "The texts",
      },
    ],
  },
  {
    name: "Notifications",
    endpoints: [
      {
        method: "get",
        path: "/notifications",
        title: "My notifications",
        access: "guest",
        query: getMyNotificationsQuery,
        example: { page: 1 },
        returns:
          "`unread`, `total`, `page`, `pages` and `notifications`. `opens` says what a tap opens",
      },
      {
        method: "post",
        path: "/notifications/read",
        title: "Mark as read",
        access: "guest",
        body: readNotificationsBody,
        fields: { ids: "Left out, all of them are marked" },
        example: { ids: [ID] },
        returns: "`message`",
      },
      {
        method: "get",
        path: "/notifications/messages",
        title: "Automatic messages",
        access: edit,
        returns:
          "Each `key` with its `variables`, and the texts and switch of `app` and `email`",
      },
      {
        method: "patch",
        path: "/notifications/messages/:key",
        title: "Change an automatic message",
        access: edit,
        description: `${TRANSLATIONS}Send only what changes. An empty text removes an added language.`,
        params: MESSAGE_KEY,
        body: updateMessageBody,
        example: {
          app: {
            title: { fr: "Votre réservation est confirmée" },
            body: { fr: "Réservation {Booking no.} · {Apartment}" },
          },
          email: { on: true },
        },
        returns: "The message",
        errors: {
          400: "A variable can't be used here (`variables` lists those that can), or it isn't sent this way",
          409: "The sign-in email can't be turned off",
        },
      },
      {
        method: "delete",
        path: "/notifications/messages/:key",
        title: "Restore an automatic message",
        access: edit,
        params: MESSAGE_KEY,
        returns: "The message with its original texts",
      },
      {
        method: "post",
        path: "/notifications/messages/:key/test",
        title: "Send a test to my email",
        access: edit,
        params: MESSAGE_KEY,
        body: testMessageBody,
        example: { language: "fr" },
        returns: "`message`",
        errors: {
          400: "This message isn't sent by email",
          502: "The email could not be sent",
        },
      },
      {
        method: "get",
        path: "/notifications/audience",
        title: "How many guests a notification would reach",
        access: edit,
        query: countAudienceQuery,
        fields: {
          language:
            "The languages it is written in, with commas between them. Left out, Arabic and English",
        },
        example: { audience: "offers", language: "ar,en,fr" },
        returns: "`guests`, the number",
      },
      {
        method: "get",
        path: "/notifications/campaigns",
        title: "Notifications that staff wrote",
        access: edit,
        query: getCampaignsQuery,
        example: { page: 1 },
        returns: "`total`, `page`, `pages` and `campaigns`",
      },
      {
        method: "post",
        path: "/notifications/campaigns",
        title: "Write a notification",
        access: edit,
        description: `${TRANSLATIONS}Each language needs both a title and a body. It reaches the guests who use one of these languages. With English, it also reaches guests who use an added language that is missing.`,
        body: campaignBody,
        fields: {
          audience:
            "`offers`: guests who accept offers. `upcoming`: guests with a stay ahead. `selected` needs `guestIds`",
          opens: "What a tap opens. `apartment` needs its `id`",
          sendAt: "Left out, it leaves within a minute",
        },
        example: {
          title: {
            ar: "رأس السنة في التجمع",
            en: "New Year in New Cairo",
            fr: "Nouvel An au Caire",
          },
          body: { ar: "احجز الآن", en: "Book now", fr: "Réservez" },
          audience: "offers",
          opens: { screen: "search" },
          sendAt: "2026-12-29T17:00:00Z",
        },
        status: 201,
        returns: "The notification",
      },
      {
        method: "delete",
        path: "/notifications/campaigns/:id",
        title: "Cancel a scheduled notification",
        access: edit,
        returns: "The notification",
        errors: { 409: "It was already sent" },
      },
    ],
  },
  {
    name: "Payments",
    endpoints: [
      {
        method: "get",
        path: "/payments",
        title: "List payments and refunds",
        access: money,
        query: getPaymentsQuery,
        fields: { ...period.fields, q: "Text to search for" },
        example: { tab: "all", period: "month", page: 1 },
        returns:
          "`period`, `stats`, `total`, `page`, `pages` and `transactions`",
        localized: true,
      },
      {
        method: "get",
        path: "/payments/:number/receipt",
        title: "Receipt",
        access: money,
        params: { number: "The payment's number, such as `PM-10042`" },
        returns: "A PDF file",
        localized: true,
      },
      {
        method: "post",
        path: "/payments/refunds/:id/sent",
        title: "Mark a refund as sent",
        access: ["refunds:approve"],
        returns: "`message`",
        errors: { 409: "It was already sent" },
      },
    ],
  },
  {
    name: "Reports",
    description:
      "The words in the files are in Arabic when `X-Locale` is `ar`, and in English otherwise.",
    endpoints: [
      {
        method: "post",
        path: "/reports/visits",
        title: "Count that the app was opened",
        access: "public",
        description:
          "Send it once when the app opens, and again with `viewed` when the guest opens an apartment or a car.",
        body: recordVisitBody,
        fields: {
          deviceId: "A random value that the app makes on first use and keeps",
        },
        example: { deviceId: "3f0c9a52-device", platform: "ios", viewed: true },
        status: 204,
        returns: "Nothing",
      },
      {
        method: "get",
        path: "/reports/overview",
        title: "The dashboard's home page",
        access: "staff",
        returns:
          "Revenue, bookings, occupancy, guests, tasks and today's arrivals. Parts that need another permission are `null`",
        localized: true,
      },
      {
        method: "get",
        path: "/reports",
        title: "Report of a period",
        access: money,
        ...period,
        returns:
          "Revenue, nights, steps to payment, sources, methods and devices",
        localized: true,
      },
      {
        method: "get",
        path: "/reports/report.pdf",
        title: "The full report",
        access: money,
        ...period,
        returns: "A PDF file",
        localized: true,
      },
      {
        method: "get",
        path: "/reports/occupancy.pdf",
        title: "Occupancy of each apartment",
        access: either,
        ...period,
        returns: "A PDF file",
        localized: true,
      },
      {
        method: "get",
        path: "/reports/bookings.xlsx",
        title: "Bookings made in the period",
        access: either,
        ...period,
        returns: "An Excel file",
        localized: true,
      },
      {
        method: "get",
        path: "/reports/payments.xlsx",
        title: "Payments and refunds of the period",
        access: money,
        ...period,
        returns: "An Excel file",
        localized: true,
      },
      {
        method: "get",
        path: "/reports/guests.xlsx",
        title: "All guest accounts",
        access: ["bookings:manage"],
        returns: "An Excel file",
        localized: true,
      },
    ],
  },
  {
    name: "Older onboarding screens",
    description:
      "They still work, but the app design uses `welcome` from `GET /api/content`.",
    endpoints: [
      {
        method: "get",
        path: "/preferences/onboarding",
        title: "All onboarding screens",
        access: "public",
        description:
          "With `?lang=fr`, only the visible screens of that language, in order.",
        returns: "A list of screens",
        errors: { 404: "There are none yet" },
      },
      {
        method: "get",
        path: "/preferences/onboarding/:lang",
        title: "The first screen of a language",
        access: "public",
        params: { lang: "The language code, such as `fr`" },
        returns: "One screen",
      },
      {
        method: "post",
        path: "/preferences/onboarding",
        title: "Add an onboarding screen",
        access: edit,
        description:
          "`X-Locale` is required and says the language of the screen. Any language works.",
        body: updateOnboardingBody.pick({
          image: true,
          title: true,
          desc: true,
        }),
        fields: { image: "A link to the picture" },
        example: {
          image: "https://example.com/onboarding.png",
          title: "Bienvenue",
          desc: "Bienvenue chez Royal Rent",
        },
        returns: "All the screens. The first one ever answers with `201`",
        localized: true,
      },
      {
        method: "put",
        path: "/preferences/onboarding/:id",
        title: "Change an onboarding screen",
        access: edit,
        description: "Send only the fields that change.",
        body: updateOnboardingBody,
        example: { visible: true, sortOrder: 1 },
        returns: "The screen",
      },
      {
        method: "delete",
        path: "/preferences/onboarding/:id",
        title: "Delete an onboarding screen",
        access: edit,
        returns: "`message`",
      },
    ],
  },
];
