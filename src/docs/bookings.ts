import {
  getRuleChangesQuery,
  rulesBody,
} from "../controllers/bookingRules.controller";
import {
  cancelMyBookingBody,
  changeBody,
  createBookingBody,
  getMyBookingsQuery,
  updateMyGuestsBody,
} from "../controllers/bookings.controller";
import {
  createBlockBody,
  getCalendarQuery,
} from "../controllers/calendar.controller";
import {
  cancelMyCarBookingBody,
  createCarBookingBody,
  getMyCarBookingsQuery,
} from "../controllers/carBookings.controller";
import {
  cancelBookingBody,
  confirmPaymentBody,
  createStaffBookingBody,
  declineChangeBody,
  getBookingsQuery,
  getChangesQuery,
  setDoorCodeBody,
} from "../controllers/manageBookings.controller";
import {
  assignDriverBody,
  cancelCarBookingBody,
  confirmCarPaymentBody,
  createStaffCarBookingBody,
  declineCarCancellationBody,
  getCarBookingsQuery,
} from "../controllers/manageCarBookings.controller";
import { createReviewBody } from "../controllers/reviews.controller";
import { ID, Section } from "./types";

const manage: ["bookings:manage"] = ["bookings:manage"];
const view: ["bookings:manage", "refunds:approve"] = [
  "bookings:manage",
  "refunds:approve",
];
const settings: ["settings:manage"] = ["settings:manage"];
const MAINTENANCE = "Bookings are paused for maintenance. Show `message`";
const RULES = "The dates or guests break a rule. `message` says which";
const FEE = "Whole EGP to keep. Left out, the cancellation policy decides";
const PAID = "Set it when the guest has already paid in full";

const rental = {
  service: "with_driver",
  pickUp: "2026-12-24T10:00",
  dropOff: "2026-12-27T10:00",
  from: { type: "apartment" },
  to: { type: "airport", text: "Cairo International Airport, Terminal 3" },
  apartmentBookingId: ID,
};
const rentalFields = {
  from: "`apartment` uses the linked apartment booking. `airport` and `address` need `text`",
  to: "The same as `from`. An airport on either side adds the airport fee once",
  apartmentBookingId:
    "A confirmed apartment booking. Needed for an `apartment` place",
};

export const bookingSections: Section[] = [
  {
    name: "My bookings",
    description:
      "For the app. Dates are days in Cairo, and the check-out day is not a booked night. A new booking holds its nights until `payUntil`.",
    endpoints: [
      {
        method: "post",
        path: "/bookings",
        title: "Book an apartment",
        access: "guest",
        body: createBookingBody,
        example: {
          apartmentId: ID,
          checkIn: "2026-12-24",
          checkOut: "2026-12-27",
          adults: 2,
          children: 1,
        },
        status: 201,
        returns: "The booking, with `status` `awaiting_payment` and `payUntil`",
        errors: {
          400: RULES,
          409: "A night is taken, the profile isn't complete, or the guest has 3 unpaid bookings",
          503: MAINTENANCE,
        },
        localized: true,
      },
      {
        method: "get",
        path: "/bookings",
        title: "List my bookings",
        access: "guest",
        query: getMyBookingsQuery,
        example: { tab: "upcoming" },
        returns: "A list of bookings",
        localized: true,
      },
      {
        method: "get",
        path: "/bookings/:id",
        title: "One of my bookings",
        access: "guest",
        returns:
          "The booking with its price, refunds, address once confirmed, `guideAvailableAt`, `idRequired` and `canReview`",
        localized: true,
      },
      {
        method: "get",
        path: "/bookings/:id/guide",
        title: "Check-in guide",
        access: "guest",
        returns:
          "`doorCode`, `validFrom`, `validUntil`, `address`, position, Wi-Fi and times",
        errors: {
          409: "Not open yet (`availableAt`), or it waits for the guest's ID (`idRequired`)",
          410: "The stay has ended",
        },
        localized: true,
      },
      {
        method: "get",
        path: "/bookings/:id/cancellation",
        title: "What cancelling now would cost",
        access: "guest",
        returns:
          "`free`, `freeUntil`, `amountPaid`, `cancellationFee` and `refundAmount`",
        errors: { 409: "It can't be cancelled any more" },
      },
      {
        method: "post",
        path: "/bookings/:id/cancel",
        title: "Cancel my booking",
        access: "guest",
        description:
          "An unpaid booking is cancelled at once. For a paid one, the answer is `202` when staff have to approve it first.",
        body: cancelMyBookingBody,
        example: { reason: "Change of plans" },
        returns: "`cancelled` and `booking`",
        errors: {
          409: "It can't be cancelled any more, or it was already asked",
        },
      },
      {
        method: "post",
        path: "/bookings/:id/changes/preview",
        title: "Price new dates",
        access: "guest",
        body: changeBody,
        fields: { type: "`extend` needs `checkOut`. `dates` needs both dates" },
        example: { type: "extend", checkOut: "2026-12-29" },
        returns: "The new `total`, the `currentTotal` and the `difference`",
        errors: {
          400: RULES,
          409: "A night is taken, or it's too late to change",
        },
      },
      {
        method: "post",
        path: "/bookings/:id/changes",
        title: "Ask for new dates",
        access: "guest",
        body: changeBody,
        fields: { type: "`extend` needs `checkOut`. `dates` needs both dates" },
        example: {
          type: "dates",
          checkIn: "2026-12-25",
          checkOut: "2026-12-28",
        },
        status: 201,
        returns: "The request. The booking shows it as `openChange`",
        errors: {
          400: RULES,
          409: "A night is taken, it's too late, or another request is open",
          503: MAINTENANCE,
        },
      },
      {
        method: "patch",
        path: "/bookings/:id/guests",
        title: "Change the number of guests",
        access: "guest",
        body: updateMyGuestsBody,
        example: { adults: 2, children: 0 },
        returns: "The booking",
        errors: { 400: "Too many guests for this apartment" },
      },
      {
        method: "post",
        path: "/bookings/:id/review",
        title: "Review my stay",
        access: "guest",
        description: "Send JSON, or a form when there are photos.",
        body: createReviewBody,
        fields: {
          rating: "1 to 5",
          liked:
            "Any of `cleanliness`, `location`, `quietness`, `communication` and `appliances`. In a form, put commas between them",
        },
        files: {
          photos: { description: "Up to 5 photos, 10 MB each", many: true },
        },
        example: {
          rating: 5,
          liked: ["cleanliness", "location"],
          text: "A lovely stay",
        },
        status: 201,
        returns: "`message` and `status`: `published` or `pending`",
        errors: { 409: "Before check-out, or already reviewed" },
      },
    ],
  },
  {
    name: "Bookings in the dashboard",
    endpoints: [
      {
        method: "get",
        path: "/bookings/manage",
        title: "List and search bookings",
        access: view,
        query: getBookingsQuery,
        fields: {
          from: "With `to`: bookings with a night in this period",
          q: "Text to search for",
        },
        example: { tab: "confirmed", q: "RR-10001", page: 1 },
        returns:
          "`total`, `page`, `pages` and `bookings`. `idStatus` is `not_uploaded`, `pending`, `accepted` or `declined`, and `null` when the guest has no account",
      },
      {
        method: "post",
        path: "/bookings/manage",
        title: "Add a booking from a phone call",
        access: manage,
        body: createStaffBookingBody,
        fields: { paidWith: PAID },
        example: {
          apartmentId: ID,
          guestName: "Ahmed Hussein",
          guestPhone: "+20 100 000 0000",
          guestEmail: "guest@example.com",
          checkIn: "2026-12-24",
          checkOut: "2026-12-27",
          adults: 2,
          paidWith: "cash",
        },
        status: 201,
        returns: "The booking",
        errors: { 400: RULES, 409: "A night is taken" },
      },
      {
        method: "get",
        path: "/bookings/manage/:id",
        title: "One booking",
        access: view,
        returns:
          "The booking with the guest, door code, `activity` and what a `cancellation` would cost",
      },
      {
        method: "post",
        path: "/bookings/manage/:id/confirm-payment",
        title: "Record a payment",
        access: manage,
        body: confirmPaymentBody,
        example: { method: "instapay" },
        returns: "The booking, now `confirmed`",
        errors: { 409: "Already paid, or cancelled" },
      },
      {
        method: "post",
        path: "/bookings/manage/:id/cancel",
        title: "Cancel a booking",
        access: view,
        description: "A paid booking needs `refunds:approve`.",
        body: cancelBookingBody,
        fields: { fee: FEE },
        example: { reason: "The guest asked by phone", fee: 0 },
        returns: "The booking",
        errors: {
          400: "The fee is more than the guest paid",
          409: "It can't be cancelled",
        },
      },
      {
        method: "post",
        path: "/bookings/manage/:id/changes",
        title: "Change the dates",
        access: manage,
        body: changeBody,
        fields: { type: "`extend` needs `checkOut`. `dates` needs both dates" },
        example: { type: "extend", checkOut: "2026-12-29" },
        status: 201,
        returns:
          "The request: `applied`, or `awaiting_payment` when a difference has to be paid",
        errors: { 400: RULES, 409: "A night is taken" },
      },
      {
        method: "post",
        path: "/bookings/manage/:id/send-guide",
        title: "Open the check-in guide now",
        access: manage,
        returns: "The booking",
        errors: { 409: "The booking isn't confirmed" },
      },
      {
        method: "put",
        path: "/bookings/manage/:id/door-code",
        title: "Create or set a door code",
        access: ["doorCodes:create"],
        body: setDoorCodeBody,
        fields: { code: "4 to 8 digits. Left out, the server creates one" },
        example: { code: "4719" },
        returns: "The booking",
        errors: { 409: "The booking isn't confirmed" },
      },
      {
        method: "get",
        path: "/bookings/manage/changes",
        title: "Requests to extend, change dates or cancel",
        access: view,
        query: getChangesQuery,
        example: { tab: "pending", page: 1 },
        returns: "`pending`, `total`, `page`, `pages` and `requests`",
      },
      {
        method: "post",
        path: "/bookings/manage/changes/:id/approve",
        title: "Approve a request",
        access: view,
        description:
          "Cancellations need `refunds:approve`, and date changes `bookings:manage`.",
        returns: "The request",
        errors: { 409: "Already decided" },
      },
      {
        method: "post",
        path: "/bookings/manage/changes/:id/decline",
        title: "Decline a request",
        access: view,
        body: declineChangeBody,
        fields: { reason: "The guest reads it" },
        example: { reason: "The apartment is booked on these days" },
        returns: "The request",
        errors: { 409: "Already decided" },
      },
      {
        method: "post",
        path: "/bookings/manage/changes/:id/confirm-payment",
        title: "Record the payment of a difference",
        access: manage,
        body: confirmPaymentBody,
        example: { method: "cash" },
        returns: "The booking with its new dates",
        errors: { 409: "The request isn't waiting for payment" },
      },
    ],
  },
  {
    name: "Calendar",
    endpoints: [
      {
        method: "get",
        path: "/calendar",
        title: "Bookings and blocked dates of every apartment",
        access: manage,
        query: getCalendarQuery,
        fields: { to: "Up to 100 days after `from`" },
        example: { from: "2026-12-01", to: "2027-01-01" },
        returns: "Each apartment with its entries",
      },
      {
        method: "post",
        path: "/calendar/blocks",
        title: "Block dates",
        access: manage,
        body: createBlockBody,
        fields: {
          to: "The first day the apartment is free again",
          reason: "`website_booking` for a booking made on the website",
        },
        example: {
          apartmentId: ID,
          from: "2026-12-24",
          to: "2026-12-27",
          reason: "website_booking",
          note: "Booking 1042",
        },
        status: 201,
        returns: "The block",
        errors: { 409: "A night is taken" },
      },
      {
        method: "delete",
        path: "/calendar/blocks/:id",
        title: "Free blocked dates",
        access: manage,
        returns: "`message`",
      },
    ],
  },
  {
    name: "Booking rules",
    endpoints: [
      {
        method: "get",
        path: "/booking-rules",
        title: "Read the rules",
        access: "public",
        returns: "Every rule with its value",
      },
      {
        method: "put",
        path: "/booking-rules",
        title: "Change the rules",
        access: settings,
        description: "Send only the rules that change.",
        body: rulesBody,
        fields: {
          serviceFee: "Whole EGP for each booking",
          airportFee: "Whole EGP",
          paymentMinutes: "How long an unpaid booking holds its nights",
          autoRefund: "When off, cancelling a paid booking waits for approval",
          requireId: "The check-in guide waits for an accepted ID",
          autoPublishReviews: "Reviews of 4 stars and up need no approval",
          arrivalReminderHours:
            "Hours before arrival. An empty list sends none",
          carHoursTo: "`00:00` is midnight",
          supportFrom: "The same as `supportTo` means all day",
        },
        example: { checkInTime: "15:00", freeCancelHours: 24 },
        returns: "Every rule with its value",
      },
      {
        method: "get",
        path: "/booking-rules/changes",
        title: "Who changed which rule",
        access: settings,
        query: getRuleChangesQuery,
        example: { page: 1 },
        returns: "`total`, `page`, `pages` and `changes`",
      },
      {
        method: "get",
        path: "/booking-rules/exceptions",
        title: "Apartments with their own times or minimum stay",
        access: settings,
        returns: "A list with each `title` and its own `rules`",
      },
    ],
  },
  {
    name: "My car bookings",
    endpoints: [
      {
        method: "post",
        path: "/car-bookings",
        title: "Book a car",
        access: "guest",
        body: createCarBookingBody,
        fields: {
          ...rentalFields,
          hasLicence: "Must be `true` for `self_drive`",
        },
        example: { carId: ID, ...rental },
        status: 201,
        returns: "The booking, with `status` `awaiting_payment` and `payUntil`",
        errors: {
          400: "A time, a place or the licence isn't valid. `message` says which",
          409: "The car is taken, the profile isn't complete, or the guest has too many unpaid bookings",
          503: MAINTENANCE,
        },
        localized: true,
      },
      {
        method: "get",
        path: "/car-bookings",
        title: "List my car bookings",
        access: "guest",
        query: getMyCarBookingsQuery,
        example: { tab: "upcoming" },
        returns: "A list of bookings",
        localized: true,
      },
      {
        method: "get",
        path: "/car-bookings/:id",
        title: "One of my car bookings",
        access: "guest",
        returns:
          "The booking. `driver` and `plate` are `null` until `detailsAvailableAt`",
        localized: true,
      },
      {
        method: "get",
        path: "/car-bookings/:id/cancellation",
        title: "What cancelling now would cost",
        access: "guest",
        returns:
          "`free`, `freeUntil`, `amountPaid`, `cancellationFee` and `refundAmount`",
        errors: { 409: "It can't be cancelled any more" },
      },
      {
        method: "post",
        path: "/car-bookings/:id/cancel",
        title: "Cancel my car booking",
        access: "guest",
        description:
          "An unpaid booking is cancelled at once. For a paid one, the answer is `202` when staff have to approve it first.",
        body: cancelMyCarBookingBody,
        example: { reason: "Change of plans" },
        returns: "`cancelled` and `booking`",
        errors: {
          409: "It can't be cancelled any more, or it was already asked",
        },
      },
    ],
  },
  {
    name: "Car bookings in the dashboard",
    endpoints: [
      {
        method: "get",
        path: "/car-bookings/manage",
        title: "List and search car bookings",
        access: view,
        query: getCarBookingsQuery,
        fields: { q: "Text to search for" },
        example: { tab: "needs_driver", page: 1 },
        returns:
          "`needingDriver`, `cancelRequests`, `total`, `page`, `pages` and `bookings`",
      },
      {
        method: "post",
        path: "/car-bookings/manage",
        title: "Add a car booking from a phone call",
        access: manage,
        body: createStaffCarBookingBody,
        fields: { ...rentalFields, paidWith: PAID },
        example: {
          carId: ID,
          ...rental,
          guestName: "Ahmed Hussein",
          guestPhone: "+20 100 000 0000",
          paidWith: "cash",
        },
        status: 201,
        returns: "The booking",
        errors: { 409: "The car is taken" },
      },
      {
        method: "get",
        path: "/car-bookings/manage/:id",
        title: "One car booking",
        access: view,
        returns: "The booking, and what a `cancellation` would cost",
      },
      {
        method: "post",
        path: "/car-bookings/manage/:id/confirm-payment",
        title: "Record a payment",
        access: manage,
        body: confirmCarPaymentBody,
        example: { method: "cash" },
        returns: "The booking, now `confirmed`",
        errors: { 409: "Already paid, or cancelled" },
      },
      {
        method: "get",
        path: "/car-bookings/manage/:id/drivers",
        title: "Drivers for this trip",
        access: manage,
        returns:
          "Each driver with `status`: `available`, `busy`, `licence_expires` or `assigned`",
      },
      {
        method: "put",
        path: "/car-bookings/manage/:id/driver",
        title: "Assign a driver",
        access: manage,
        body: assignDriverBody,
        fields: {
          plate: "Left out, the car's own plate stays",
          sendDetailsAutomatically:
            "Shows the driver to the guest some hours before pick-up",
        },
        example: { driverId: ID, plate: "ABC 1234" },
        returns: "The booking",
        errors: { 409: "The driver is busy, inactive or has an old licence" },
      },
      {
        method: "post",
        path: "/car-bookings/manage/:id/send-driver",
        title: "Show the driver to the guest now",
        access: manage,
        returns: "The booking",
        errors: { 409: "There is no driver, or the booking isn't confirmed" },
      },
      {
        method: "post",
        path: "/car-bookings/manage/:id/cancel",
        title: "Cancel, or approve a guest's request",
        access: view,
        description: "A paid booking needs `refunds:approve`.",
        body: cancelCarBookingBody,
        fields: { fee: FEE },
        example: { reason: "The guest asked by phone" },
        returns: "The booking",
        errors: {
          400: "The fee is more than the guest paid",
          409: "It can't be cancelled",
        },
      },
      {
        method: "post",
        path: "/car-bookings/manage/:id/decline-cancellation",
        title: "Decline a request to cancel",
        access: view,
        description: "A paid booking needs `refunds:approve`.",
        body: declineCarCancellationBody,
        fields: { reason: "The guest reads it" },
        example: { reason: "Pick-up is in one hour" },
        returns: "The booking",
        errors: { 409: "There is no open request" },
      },
    ],
  },
];
