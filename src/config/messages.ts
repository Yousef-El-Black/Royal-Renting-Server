export type Text = { ar: string; en: string; [language: string]: string };
export type MessageDefault = {
  // Guests can turn off each group in the app. "always" can't be turned off.
  group: "bookingUpdates" | "checkInReminder" | "checkInGuide" | "always";
  variables: readonly Variable[];
  app?: { on: boolean; title: Text; body: Text };
  email?: { on: boolean; subject: Text; body: Text };
};

export const VARIABLES = [
  "Guest name",
  "Booking no.",
  "Apartment",
  "Car",
  "Check-in date",
  "Check-in time",
  "Check-out date",
  "Check-out time",
  "Pick-up time",
  "Drop-off time",
  "Driver",
  "Amount",
  "Reason",
  "Pay until",
  "Code",
] as const;
export type Variable = (typeof VARIABLES)[number];

const STAY = [
  "Guest name",
  "Booking no.",
  "Apartment",
  "Check-in date",
  "Check-in time",
  "Check-out date",
  "Check-out time",
] as const;
const RENTAL = [
  "Guest name",
  "Booking no.",
  "Car",
  "Pick-up time",
  "Drop-off time",
] as const;

// The messages guests get until someone edits them in the dashboard.
export const MESSAGES = {
  sign_in_code: {
    group: "always",
    variables: ["Code"],
    email: {
      on: true,
      subject: {
        ar: "كود الدخول إلى رويال رينت",
        en: "Your Royal Rent sign-in code",
      },
      body: {
        ar: "كود الدخول الخاص بك هو: {Code}\nالكود صالح لمدة 10 دقائق. إذا لم تطلب هذا الكود، تجاهل هذه الرسالة.",
        en: "Your sign-in code is: {Code}\nIt is valid for 10 minutes. If you did not request it, ignore this email.",
      },
    },
  },
  booking_confirmed: {
    group: "bookingUpdates",
    variables: STAY,
    app: {
      on: true,
      title: { ar: "تم تأكيد حجزك", en: "Your booking is confirmed" },
      body: {
        ar: "حجز {Booking no.} · {Apartment} · من {Check-in date} إلى {Check-out date}",
        en: "Booking {Booking no.} · {Apartment} · {Check-in date} to {Check-out date}",
      },
    },
    email: {
      on: true,
      subject: {
        ar: "تم تأكيد حجزك في {Apartment}",
        en: "Your booking at {Apartment} is confirmed",
      },
      body: {
        ar: "مرحبًا {Guest name}، تم تأكيد حجزك من {Check-in date} إلى {Check-out date}. سيصلك دليل الدخول وكود الباب قبل وصولك.\n\nرقم الحجز: {Booking no.}",
        en: "Hello {Guest name}, your booking from {Check-in date} to {Check-out date} is confirmed. Your check-in guide and door code will reach you before you arrive.\n\nBooking number: {Booking no.}",
      },
    },
  },
  car_confirmed: {
    group: "bookingUpdates",
    variables: RENTAL,
    app: {
      on: true,
      title: { ar: "تم حجز سيارتك", en: "Your car is booked" },
      body: {
        ar: "حجز {Booking no.} · {Car} · الاستلام {Pick-up time}",
        en: "Booking {Booking no.} · {Car} · Pick-up {Pick-up time}",
      },
    },
    email: {
      on: true,
      subject: { ar: "تم حجز {Car}", en: "Your {Car} is booked" },
      body: {
        ar: "مرحبًا {Guest name}، تم حجز {Car}. الاستلام {Pick-up time} والتسليم {Drop-off time}. ستظهر بيانات السيارة في التطبيق قبل موعد الاستلام.\n\nرقم الحجز: {Booking no.}",
        en: "Hello {Guest name}, your {Car} is booked. Pick-up is {Pick-up time} and drop-off is {Drop-off time}. The car's details appear in the app before pick-up.\n\nBooking number: {Booking no.}",
      },
    },
  },
  payment_received: {
    group: "bookingUpdates",
    variables: ["Guest name", "Booking no.", "Amount"],
    app: {
      on: true,
      title: { ar: "تم استلام الدفع", en: "Payment received" },
      body: {
        ar: "{Amount} · حجز {Booking no.}",
        en: "{Amount} · Booking {Booking no.}",
      },
    },
    email: {
      on: true,
      subject: {
        ar: "إيصال دفع الحجز {Booking no.}",
        en: "Payment receipt for booking {Booking no.}",
      },
      body: {
        ar: "مرحبًا {Guest name}، استلمنا {Amount} لحجز {Booking no.}. شكرًا لك.",
        en: "Hello {Guest name}, we received {Amount} for booking {Booking no.}. Thank you.",
      },
    },
  },
  change_to_pay: {
    group: "bookingUpdates",
    variables: ["Guest name", "Booking no.", "Amount", "Pay until"],
    app: {
      on: true,
      title: { ar: "تمت الموافقة على طلبك", en: "Your change is approved" },
      body: {
        ar: "ادفع {Amount} قبل {Pay until} لتأكيد المواعيد الجديدة لحجز {Booking no.}",
        en: "Pay {Amount} before {Pay until} to confirm the new dates of booking {Booking no.}",
      },
    },
    email: {
      on: true,
      subject: {
        ar: "أكمل تعديل الحجز {Booking no.}",
        en: "Finish changing booking {Booking no.}",
      },
      body: {
        ar: "مرحبًا {Guest name}، تمت الموافقة على المواعيد الجديدة. ادفع {Amount} من التطبيق قبل {Pay until} لتأكيدها.",
        en: "Hello {Guest name}, your new dates are approved. Pay {Amount} in the app before {Pay until} to confirm them.",
      },
    },
  },
  change_applied: {
    group: "bookingUpdates",
    variables: STAY,
    app: {
      on: true,
      title: { ar: "تم تعديل حجزك", en: "Your booking was changed" },
      body: {
        ar: "{Apartment} · من {Check-in date} إلى {Check-out date}",
        en: "{Apartment} · {Check-in date} to {Check-out date}",
      },
    },
  },
  request_declined: {
    group: "bookingUpdates",
    variables: ["Guest name", "Booking no.", "Reason"],
    app: {
      on: true,
      title: {
        ar: "لم نتمكن من قبول طلبك",
        en: "We couldn't accept your request",
      },
      body: {
        ar: "حجز {Booking no.}: {Reason}",
        en: "Booking {Booking no.}: {Reason}",
      },
    },
  },
  booking_cancelled: {
    group: "bookingUpdates",
    variables: ["Guest name", "Booking no.", "Amount"],
    app: {
      on: true,
      title: { ar: "تم إلغاء حجزك", en: "Your booking was cancelled" },
      body: {
        ar: "حجز {Booking no.} · المبلغ المسترد {Amount}",
        en: "Booking {Booking no.} · Refund {Amount}",
      },
    },
    email: {
      on: true,
      subject: {
        ar: "تم إلغاء الحجز {Booking no.}",
        en: "Booking {Booking no.} was cancelled",
      },
      body: {
        ar: "مرحبًا {Guest name}، تم إلغاء الحجز {Booking no.}. المبلغ المسترد: {Amount}، ويصل إلى نفس وسيلة الدفع خلال 5 إلى 10 أيام عمل.",
        en: "Hello {Guest name}, booking {Booking no.} was cancelled. Refund: {Amount}. It reaches the same payment method in 5 to 10 working days.",
      },
    },
  },
  guide_ready: {
    group: "checkInGuide",
    variables: STAY,
    app: {
      on: true,
      title: { ar: "دليل الدخول جاهز", en: "Your check-in guide is ready" },
      body: {
        ar: "كود الباب وتعليمات الوصول في حجوزاتي",
        en: "Door code and arrival instructions are in My bookings",
      },
    },
    email: {
      on: true,
      subject: {
        ar: "دليل الدخول إلى {Apartment} جاهز",
        en: "Your check-in guide for {Apartment} is ready",
      },
      // The door code stays in the app, where only the guest can open it.
      body: {
        ar: "مرحبًا {Guest name}، ستجد كود الباب والعنوان وبيانات الواي فاي في التطبيق داخل حجوزاتي. تسجيل الدخول من {Check-in time} يوم {Check-in date}.",
        en: "Hello {Guest name}, the door code, address and Wi-Fi details are in the app under My bookings. Check-in starts at {Check-in time} on {Check-in date}.",
      },
    },
  },
  arrival_reminder: {
    group: "checkInReminder",
    variables: STAY,
    app: {
      on: true,
      title: { ar: "اقترب موعد وصولك", en: "Your stay is coming up" },
      body: {
        ar: "{Apartment} · تسجيل الدخول {Check-in date} من {Check-in time}",
        en: "{Apartment} · Check-in {Check-in date} from {Check-in time}",
      },
    },
  },
  driver_details: {
    group: "bookingUpdates",
    variables: [...RENTAL, "Driver"],
    app: {
      on: true,
      title: { ar: "بيانات السائق", en: "Your driver's details" },
      body: {
        ar: "{Driver} سيقابلك {Pick-up time}. التفاصيل ورقم السيارة في حجوزاتي",
        en: "{Driver} will meet you {Pick-up time}. Phone and plate number are in My bookings",
      },
    },
  },
  checkout_reminder: {
    group: "checkInReminder",
    variables: STAY,
    app: {
      on: true,
      title: { ar: "تذكير بتسجيل الخروج", en: "Check-out reminder" },
      body: {
        ar: "{Apartment} · تسجيل الخروج قبل {Check-out time}",
        en: "{Apartment} · Check-out before {Check-out time}",
      },
    },
  },
  rate_stay: {
    group: "bookingUpdates",
    variables: STAY,
    app: {
      on: true,
      title: { ar: "قيّم إقامتك", en: "Rate your stay" },
      body: {
        ar: "أخبرنا عن إقامتك في {Apartment}",
        en: "Tell us about your stay at {Apartment}",
      },
    },
  },
  finish_booking: {
    group: "bookingUpdates",
    variables: STAY,
    app: {
      on: false,
      title: { ar: "أكمل حجزك", en: "Finish your booking" },
      body: {
        ar: "لم يكتمل حجز {Apartment}. احجز مرة أخرى إذا كانت المواعيد متاحة",
        en: "Your booking at {Apartment} wasn't completed. Book again if the dates are still free",
      },
    },
  },
  id_accepted: {
    group: "bookingUpdates",
    variables: ["Guest name"],
    app: {
      on: true,
      title: { ar: "تم قبول هويتك", en: "Your ID is verified" },
      body: {
        ar: "لن تحتاج إلى رفعها مرة أخرى",
        en: "You won't need to upload it again",
      },
    },
  },
  id_declined: {
    group: "always",
    variables: ["Guest name", "Reason"],
    app: {
      on: true,
      title: { ar: "ارفع هويتك مرة أخرى", en: "Please upload your ID again" },
      body: { ar: "{Reason}", en: "{Reason}" },
    },
  },
} as const satisfies Record<string, MessageDefault>;

export type MessageKey = keyof typeof MESSAGES;
export const MESSAGE_KEYS = Object.keys(MESSAGES) as MessageKey[];
export const messageDefault = (key: MessageKey): MessageDefault =>
  MESSAGES[key];
