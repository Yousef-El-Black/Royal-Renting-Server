import { z } from "zod";
import { objectId } from "../utils/objectId";
import { usedTokens, RULE_TOKENS } from "./ruleTokens";
import { languageCode, localText } from "../utils/locale";

// Everything the dashboard's "App control" pages can change, with the original
// content from the design. Saved content replaces a whole section.

// Can use the values of "Times and rules", as in "{freeCancelHours} hours".
const linkedText = (max: number, min = 0) =>
  localText(max, min).superRefine((value, ctx) => {
    for (const token of usedTokens(Object.values(value).join(" "))) {
      if (!(RULE_TOKENS as readonly string[]).includes(token)) {
        ctx.addIssue(`{${token}} isn't one of: ${RULE_TOKENS.join(", ")}`);
      }
    }
  });
const image = objectId.transform(String).nullable();
const moment = z.iso.datetime({ offset: true }).nullable();

const exactly =
  (key: "key", keys: readonly string[]) =>
  (items: { key: string }[], ctx: z.core.$RefinementCtx) => {
    if (
      items
        .map((item) => item[key])
        .sort()
        .join() !== [...keys].sort().join()
    ) {
      ctx.addIssue(`Send each of these once: ${keys.join(", ")}`);
    }
  };

const HOME_SECTIONS = [
  "upcoming_stay",
  "quick_search",
  "areas_bar",
  "cars_banner",
  "top_picks",
  "near_you",
] as const;
const home = z
  .array(
    z
      .object({
        key: z.enum(HOME_SECTIONS),
        visible: z.boolean(),
        title: localText(80),
        description: localText(200),
        opens: z.enum(["cars", "search", "favorites", "none"]),
        showFrom: moment,
        showUntil: moment,
      })
      .refine(
        ({ showFrom, showUntil }) =>
          !showFrom ||
          !showUntil ||
          Date.parse(showFrom) < Date.parse(showUntil),
        "The end must be after the start",
      ),
  )
  .superRefine(exactly("key", HOME_SECTIONS));

const homeItem = (
  key: (typeof HOME_SECTIONS)[number],
  title = { ar: "", en: "" },
  description = { ar: "", en: "" },
  opens: "cars" | "none" = "none",
) => ({
  key,
  visible: true,
  title,
  description,
  opens,
  showFrom: null,
  showUntil: null,
});

const welcome = z
  .array(
    z.object({
      visible: z.boolean(),
      title: localText(80, 1),
      description: localText(300),
      // Without a photo, the app shows the one it ships with.
      imageId: image,
    }),
  )
  .length(3);

const EMPTY_SCREENS = [
  "no_results",
  "no_bookings",
  "no_favorites",
  "no_internet",
] as const;
const emptyScreens = z
  .array(
    z.object({
      key: z.enum(EMPTY_SCREENS),
      title: localText(80, 1),
      description: localText(300),
    }),
  )
  .superRefine(exactly("key", EMPTY_SCREENS));

const search = z
  .object({
    price: z.object({
      on: z.boolean(),
      min: z.number().int().min(0).max(10_000_000),
      max: z.number().int().positive().max(10_000_000),
    }),
    bedrooms: z.boolean(),
    amenities: z.boolean(),
    rating: z.boolean(),
    defaultOrder: z.enum(["recommended", "price_asc", "price_desc", "rating"]),
  })
  .refine(({ price }) => price.min < price.max, {
    message: "The highest price must be above the lowest",
    path: ["price", "max"],
  });

const houseRules = z
  .array(z.object({ visible: z.boolean(), text: localText(200, 1) }))
  .max(50);

export const FAQ_SECTIONS = [
  "booking",
  "payment",
  "check_in",
  "cars",
  "account",
] as const;
const faq = z
  .array(
    z.object({
      visible: z.boolean(),
      section: z.enum(FAQ_SECTIONS),
      question: linkedText(200, 1),
      answer: linkedText(3000, 1),
    }),
  )
  .max(100);

export const POLICIES = [
  "booking_and_payment",
  "check_in_and_check_out",
  "house_rules",
  "cancellation_and_refunds",
  "liability",
  "privacy",
] as const;
const policies = z.object({
  // Guests are asked to accept again when the published text changes.
  askToAcceptAgain: z.boolean(),
  items: z
    .array(
      z.object({
        key: z.enum(POLICIES),
        title: localText(100, 1),
        body: linkedText(20_000),
      }),
    )
    .superRefine(exactly("key", POLICIES)),
});

const colour = z.string().regex(/^#[0-9a-f]{6}$/i, "Use a colour like #0A0A0A");
const identity = z.object({
  logoOnLight: z.object({ imageId: image }),
  logoOnDark: z.object({ imageId: image }),
  colours: z.object({
    primary: colour,
    background: colour,
    surfaces: colour,
    accent: colour,
    secondaryText: colour,
  }),
  splash: z.object({
    text: localText(80),
    seconds: z.number().min(0.5).max(5),
  }),
  whatsappButton: z.boolean(),
  apartmentBadges: z.boolean(),
  welcomeScreens: z.boolean(),
});

const phone = z
  .string()
  .trim()
  .regex(/^\+?[\d\s-]{7,20}$/, "Enter a valid phone number");
const version = z.string().regex(/^\d+\.\d+\.\d+$/, "Use a version like 1.0.0");
const settings = z.object({
  contact: z.object({
    whatsapp: phone,
    phone,
    email: z.email(),
    address: localText(200),
  }),
  languages: z
    // Add a language by its code, as in "fr": true.
    .record(languageCode, z.boolean())
    .refine(
      (list) => Object.values(list).some(Boolean),
      "Keep at least one language",
    ),
  signIn: z.object({
    // Google and Apple can be turned on once their accounts are connected.
    google: z.literal(false, "Sign in with Google isn't connected yet"),
    apple: z.literal(false, "Sign in with Apple isn't connected yet"),
    emailCode: z.literal(true, "Guests can't sign in without the email code"),
    browseWithoutAccount: z.boolean(),
  }),
  payments: z.object({
    cards: z.boolean(),
    wallets: z.boolean(),
    saveCard: z.boolean(),
  }),
  version: z.object({ ios: version, android: version, required: z.boolean() }),
  maintenance: z.object({ on: z.boolean(), message: localText(300, 1) }),
});

const messaging = z.object({
  senderName: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .regex(/^[^<>"\r\n]+$/, "Use letters and numbers only"),
  replyTo: z.union([z.literal(""), z.email()]),
  whatsapp: z.object({ on: z.boolean(), message: localText(500) }),
});

const NO_IMAGE = { imageId: null };

export const CONTENT = {
  home: {
    schema: home,
    original: [
      homeItem("upcoming_stay"),
      homeItem("quick_search"),
      homeItem("areas_bar"),
      homeItem(
        "cars_banner",
        { ar: "سيارات فاخرة بسائق", en: "Luxury cars with driver" },
        {
          ar: "من المطار إلى باب الشقة، بحجز واحد",
          en: "From the airport to your door, in one booking",
        },
        "cars",
      ),
      homeItem("top_picks", { ar: "شقق مختارة", en: "Featured stays" }),
      homeItem("near_you", { ar: "بالقرب منك", en: "Near you" }),
    ],
  },
  welcome: {
    schema: welcome,
    original: [
      {
        visible: true,
        title: {
          ar: "احجز شقتك في دقائق",
          en: "Book your apartment in minutes",
        },
        description: {
          ar: "شقق فندقية مفروشة بالكامل في أفضل مناطق القاهرة والجيزة، بصور وأسعار حقيقية.",
          en: "Fully furnished serviced apartments in the best areas of Cairo and Giza, with real photos and prices.",
        },
        ...NO_IMAGE,
      },
      {
        visible: true,
        title: { ar: "ادفع أونلاين بأمان", en: "Pay online, safely" },
        description: {
          ar: "ادفع بالبطاقة أو المحفظة الإلكترونية عبر Paymob، ويتأكد حجزك فورًا.",
          en: "Pay by card or mobile wallet through Paymob and your booking is confirmed right away.",
        },
        ...NO_IMAGE,
      },
      {
        visible: true,
        title: {
          ar: "دليل الوصول على هاتفك",
          en: "Your check-in guide, on your phone",
        },
        description: {
          ar: "العنوان وكود الباب وبيانات الواي فاي تصلك قبل وصولك.",
          en: "The address, door code and Wi-Fi details reach you before you arrive.",
        },
        ...NO_IMAGE,
      },
    ],
  },
  emptyScreens: {
    schema: emptyScreens,
    original: [
      {
        key: "no_results",
        title: { ar: "لا توجد شقق متاحة", en: "No apartments available" },
        description: {
          ar: "جرّب تغيير التواريخ أو المنطقة، أو احذف بعض الفلاتر لعرض شقق أكثر.",
          en: "Try changing your dates or area, or remove some filters to see more apartments.",
        },
      },
      {
        key: "no_bookings",
        title: { ar: "لا توجد حجوزات بعد", en: "No bookings yet" },
        description: {
          ar: "بعد الحجز ستظهر هنا تفاصيل إقامتك ودليل الوصول وكود الباب.",
          en: "Once you book, your stay details, check-in guide and door code will appear here.",
        },
      },
      {
        key: "no_favorites",
        title: { ar: "لا توجد شقق محفوظة", en: "No saved apartments" },
        description: {
          ar: "اضغط على القلب في أي شقة تعجبك لتجدها بسهولة لاحقًا.",
          en: "Tap the heart on any apartment you like to find it easily later.",
        },
      },
      {
        key: "no_internet",
        title: { ar: "لا يوجد اتصال بالإنترنت", en: "No internet connection" },
        description: {
          ar: "تحقق من الواي فاي أو بيانات الهاتف وحاول مرة أخرى.",
          en: "Check your Wi-Fi or mobile data and try again.",
        },
      },
    ],
  },
  search: {
    schema: search,
    original: {
      price: { on: true, min: 1500, max: 6000 },
      bedrooms: true,
      amenities: true,
      rating: false,
      defaultOrder: "recommended",
    },
  },
  houseRules: {
    schema: houseRules,
    original: [
      { visible: true, text: { ar: "ممنوع التدخين", en: "No smoking" } },
      { visible: true, text: { ar: "ممنوع إقامة الحفلات", en: "No parties" } },
      {
        visible: true,
        text: {
          ar: "عدد الضيوف مطابق للحجز",
          en: "The number of guests must match the booking",
        },
      },
    ],
  },
  faq: {
    schema: faq,
    original: [
      {
        visible: true,
        section: "check_in",
        question: {
          ar: "كيف أحصل على كود الباب؟",
          en: "How do I get the door code?",
        },
        answer: {
          ar: "كود الباب موجود في «دليل الوصول» داخل حجوزاتي، ويتغير مع كل ضيف.",
          en: "The door code is in “Check-in guide” under My bookings, and it changes with every guest.",
        },
      },
      {
        visible: true,
        section: "payment",
        question: {
          ar: "متى أسترد المبلغ إذا ألغيت الحجز؟",
          en: "When will I get my refund if I cancel?",
        },
        answer: {
          ar: "الإلغاء مجاني حتى {freeCancelHours} ساعة قبل الوصول، ويعود المبلغ إلى نفس وسيلة الدفع خلال {refundDaysFrom} إلى {refundDaysTo} أيام عمل.",
          en: "Cancelling is free up to {freeCancelHours} hours before arrival. The money goes back to the same payment method in {refundDaysFrom} to {refundDaysTo} working days.",
        },
      },
      {
        visible: true,
        section: "booking",
        question: {
          ar: "هل يمكنني تمديد إقامتي؟",
          en: "Can I extend my stay?",
        },
        answer: {
          ar: "نعم، إذا كانت الشقة متاحة. اطلب التمديد من تفاصيل الحجز حتى الساعة {extendUntilTime} يوم المغادرة.",
          en: "Yes, if the apartment is free. Ask for it in your booking details until {extendUntilTime} on the check-out day.",
        },
      },
    ],
  },
  policies: {
    schema: policies,
    original: {
      askToAcceptAgain: true,
      items: [
        {
          key: "booking_and_payment",
          title: { ar: "الحجز والدفع", en: "Booking and payment" },
          body: {
            ar: "يتأكد الحجز بعد إتمام الدفع الكامل أونلاين عبر Paymob، ويصلك التأكيد على بريدك الإلكتروني.",
            en: "Bookings are confirmed once full online payment is completed via Paymob, and a confirmation is sent to your email.",
          },
        },
        {
          key: "check_in_and_check_out",
          title: { ar: "الوصول والمغادرة", en: "Check-in and check-out" },
          body: {
            ar: "يبدأ الوصول الساعة {checkInTime}، والمغادرة قبل الساعة {checkOutTime} ما لم يُتفق على غير ذلك.",
            en: "Check-in starts at {checkInTime} and check-out is before {checkOutTime} unless agreed otherwise.",
          },
        },
        {
          key: "house_rules",
          title: { ar: "قواعد الشقة", en: "House rules" },
          body: {
            ar: "ممنوع التدخين وإقامة الحفلات، ويجب أن يطابق عدد الضيوف الحجز.",
            en: "No smoking or parties, and the number of guests must match the booking.",
          },
        },
        {
          key: "cancellation_and_refunds",
          title: { ar: "الإلغاء والاسترداد", en: "Cancellation and refunds" },
          body: {
            ar: "الإلغاء مجاني حتى {freeCancelHours} ساعة قبل الوصول، وبعدها يُحتسب سعر ليلة واحدة.",
            en: "Free cancellation up to {freeCancelHours} hours before check-in. After that, one night is charged.",
          },
        },
        {
          key: "liability",
          title: { ar: "المسؤولية", en: "Liability" },
          body: {
            ar: "الضيف مسؤول عن أي تلف يحدث خلال الإقامة حسب تقدير فريق رويال رينت.",
            en: "Guests are responsible for any damage during the stay, as assessed by the Royal Rent team.",
          },
        },
        // The design has no text for it. The app hides it until it is written.
        {
          key: "privacy",
          title: { ar: "الخصوصية", en: "Privacy" },
          body: { ar: "", en: "" },
        },
      ],
    },
  },
  identity: {
    schema: identity,
    original: {
      logoOnLight: NO_IMAGE,
      logoOnDark: NO_IMAGE,
      colours: {
        primary: "#0A0A0A",
        background: "#FFFFFF",
        surfaces: "#F3F2EE",
        accent: "#B08D57",
        secondaryText: "#5C584F",
      },
      splash: {
        text: {
          ar: "شقق فندقية وسيارات فاخرة",
          en: "Serviced apartments & luxury cars",
        },
        seconds: 2,
      },
      whatsappButton: true,
      apartmentBadges: true,
      welcomeScreens: true,
    },
  },
  settings: {
    schema: settings,
    original: {
      contact: {
        whatsapp: "01011771113",
        phone: "+20 101 177 1113",
        email: "stay@royalrentgroup.com",
        address: {
          ar: "كلوف مول، القاهرة الجديدة",
          en: "Clove Mall, New Cairo",
        },
      },
      languages: { ar: true, en: true },
      signIn: {
        google: false,
        apple: false,
        emailCode: true,
        browseWithoutAccount: true,
      },
      payments: { cards: true, wallets: true, saveCard: true },
      version: { ios: "1.0.0", android: "1.0.0", required: false },
      maintenance: {
        on: false,
        message: {
          ar: "الحجز متوقف مؤقتًا للصيانة. حاول مرة أخرى بعد قليل.",
          en: "Booking is paused for maintenance. Please try again soon.",
        },
      },
    },
  },
  messaging: {
    schema: messaging,
    original: {
      senderName: "Royal Rent",
      replyTo: "",
      whatsapp: {
        on: true,
        message: {
          ar: "مرحبًا رويال رينت، لدي استفسار",
          en: "Hello Royal Rent, I have a question",
        },
      },
    },
  },
} as const satisfies Record<string, { schema: z.ZodType; original: unknown }>;

export type ContentKey = keyof typeof CONTENT;
export type ContentOf<K extends ContentKey> = z.infer<
  (typeof CONTENT)[K]["schema"]
>;

export const CONTENT_KEYS = Object.keys(CONTENT) as ContentKey[];

// These pages have one "Save" button, so what is saved is live at once.
export const WITHOUT_DRAFT: readonly ContentKey[] = ["settings", "messaging"];
