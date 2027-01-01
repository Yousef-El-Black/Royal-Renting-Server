import { amenityBody } from "../controllers/amenities.controller";
import {
  getAvailabilityQuery,
  manageApartmentsQuery,
  orderApartmentsBody,
  quoteApartmentQuery,
} from "../controllers/apartments.controller";
import { areaBody } from "../controllers/areas.controller";
import { carTypeBody } from "../controllers/carTypes.controller";
import {
  createCarBlockBody,
  getCarsQuery,
  quoteCarQuery,
} from "../controllers/cars.controller";
import { driverBody } from "../controllers/drivers.controller";
import {
  getApartmentReviewsQuery,
  manageReviewsQuery,
  updateReviewBody,
} from "../controllers/reviews.controller";
import {
  createApartmentBody,
  searchQuery,
  updateApartmentBody,
} from "../utils/apartmentInput";
import { createCarBody, updateCarBody } from "../utils/carInput";
import { Endpoint, ID, Section } from "./types";

const edit: ["listings:edit"] = ["listings:edit"];
const plan: ["listings:edit", "bookings:manage"] = [
  "listings:edit",
  "bookings:manage",
];
const PATCHLIKE = "Send only the fields that change.";

const apartmentFields = {
  area: "Size in m²",
  areaId: "The neighbourhood, from `GET /api/areas/manage`",
  price: "Whole EGP for a normal night",
  weekendPrice: "Whole EGP. `null` means the normal price",
  weekendNights: "Counted from Sunday = 0, so `[5, 6]` is Friday and Saturday",
  seasonalPrices: "`from` and `to` are both included. Seasons can't overlap",
  photos:
    "In order; the first is the cover. Upload each with `POST /api/images` first",
  amenityIds: "From `GET /api/amenities/manage`",
  details:
    "A list with one item for each language. One object without `lang` is saved in the language of `X-Locale`. The first one needs an `address`",
  checkInGuide:
    "Its times win over the general rules. `null` follows the rules again",
  bookingsPaused: "Shows the apartment but takes no bookings",
};

const searchFields = {
  q: "Text in the apartment, area or city name, in any language",
  minPrice: "Normal night price",
  maxPrice: "Normal night price",
  minArea: "Size in m²",
  maxArea: "Size in m²",
  bedrooms: "Exact number. `4` means 4 or more",
  guests: "At least this capacity",
  amenities: "Ids with commas between them. All of them must be there",
  sort: "`nearest` also needs `lat` and `lng`",
  checkIn: "With `checkOut`: only apartments that are free",
  limit: "10 when left out, where the answer has pages",
};

const search = { query: searchQuery, fields: searchFields, localized: true };

// The lists that work the same way: areas, amenities and car types.
const list = (
  path: string,
  one: string,
  many: string,
  body: NonNullable<Endpoint["body"]>,
  partial: NonNullable<Endpoint["body"]>,
  example: Record<string, unknown>,
  deleted: string,
): Endpoint[] => [
  {
    method: "get",
    path,
    title: `${many} for the app`,
    access: "public",
    returns: "A list with each `_id` and `name`, without the hidden ones",
    localized: true,
  },
  {
    method: "get",
    path: `${path}/manage`,
    title: `${many} for the dashboard`,
    access: edit,
    returns: "A list with every language, and the hidden ones too",
  },
  {
    method: "post",
    path,
    title: `Add ${one}`,
    access: edit,
    body,
    fields: { sortOrder: "Its place in the list. Last when left out" },
    example,
    status: 201,
    returns: "What was saved",
  },
  {
    method: "put",
    path: `${path}/:id`,
    title: `Change ${one}`,
    access: edit,
    description: `${PATCHLIKE} A text is replaced as a whole, so send all its languages.`,
    body: partial,
    example: { name: example.name, visible: true },
    returns: "What was saved",
  },
  {
    method: "delete",
    path: `${path}/:id`,
    title: `Delete ${one}`,
    access: edit,
    returns: "`message`",
    ...(deleted && { errors: { 409: deleted } }),
  },
];

export const listingSections: Section[] = [
  {
    name: "Apartments",
    description:
      "Guests never get the address, the exact position (it is rounded to about 1 km) or the Wi-Fi details. Staff read those from `/api/apartments/manage`.",
    endpoints: [
      {
        method: "get",
        path: "/apartments/search",
        title: "Search apartments",
        access: "public",
        ...search,
        example: {
          guests: 2,
          minPrice: 1500,
          maxPrice: 6000,
          sort: "price_asc",
          page: 1,
          limit: 10,
        },
        returns: "`total`, `page`, `pages` and `apartments`",
      },
      {
        method: "get",
        path: "/apartments",
        title: "All apartments",
        access: "public",
        ...search,
        returns: "A plain list, with the same filters as the search",
      },
      {
        method: "get",
        path: "/apartments/filter",
        title: "Filter apartments",
        access: "public",
        ...search,
        returns: "The same as `GET /api/apartments`",
      },
      {
        method: "get",
        path: "/apartments/page",
        title: "Apartments, 10 per page",
        access: "public",
        ...search,
        example: { page: 1 },
        returns: "A plain list",
      },
      {
        method: "get",
        path: "/apartments/:id",
        title: "One apartment",
        access: "public",
        returns:
          "Texts, location, prices, photos, amenities, rating and check-in times",
        localized: true,
      },
      {
        method: "get",
        path: "/apartments/:id/quote",
        title: "Price a stay",
        access: "public",
        query: quoteApartmentQuery,
        example: { checkIn: "2026-12-24", checkOut: "2026-12-27", guests: 2 },
        returns:
          "The price of each of the `nights`, `nightCount`, `subtotal`, `serviceFee` and `total`",
        errors: {
          400: "The dates or guests break a rule. `message` says which",
          409: "A night is taken, or the apartment isn't taking bookings",
        },
      },
      {
        method: "get",
        path: "/apartments/:id/availability",
        title: "Taken nights, for the date picker",
        access: "public",
        query: getAvailabilityQuery,
        fields: { to: "Up to 400 days after `from`" },
        example: { from: "2026-12-01", to: "2027-01-01" },
        returns: "`takenNights` and `bookingsPaused`",
      },
      {
        method: "get",
        path: "/apartments/manage",
        title: "Apartments for the dashboard",
        access: edit,
        query: searchQuery.safeExtend(manageApartmentsQuery.shape),
        fields: searchFields,
        example: { status: "hidden", page: 1 },
        returns:
          "`counts`, `total`, `page`, `pages` and `apartments` with their full data",
      },
      {
        method: "get",
        path: "/apartments/manage/:id",
        title: "One apartment for the dashboard",
        access: edit,
        returns:
          "Its full data, in every language. With unpublished changes, `draft` has `savedBy`, `savedAt` and the `apartment` as it would be after publishing. Otherwise `draft` is `null`",
      },
      {
        method: "post",
        path: "/apartments",
        title: "Add an apartment",
        access: edit,
        body: createApartmentBody,
        fields: apartmentFields,
        example: {
          longitude: 31.4322,
          latitude: 30.0187,
          areaId: ID,
          area: 140,
          guestCapacity: 4,
          baths: 2,
          bedrooms: 2,
          price: 3900,
          weekendPrice: 4500,
          weekendNights: [5, 6],
          minStay: 1,
          seasonalPrices: [
            {
              name: "New Year",
              from: "2026-12-30",
              to: "2027-01-02",
              price: 5500,
            },
          ],
          photos: [
            {
              imageId: ID,
              room: "living_room",
              caption: { ar: "غرفة المعيشة", en: "Living room" },
            },
          ],
          amenityIds: [ID],
          details: [
            {
              lang: "en",
              title: "Olive Suite",
              about: "Two bedrooms near the mall",
              address: "Building 31",
              rules: ["No smoking"],
            },
            { lang: "ar", title: "جناح أوليف" },
            { lang: "fr", title: "Suite Olive" },
          ],
          checkInGuide: { wifiName: "RoyalRent_31", wifiPassword: "password" },
          visible: true,
        },
        status: 201,
        returns: "`message` and `apartment`",
        errors: { 400: "A field, or an area, amenity or photo, isn't valid" },
      },
      {
        method: "put",
        path: "/apartments/:id",
        title: "Change an apartment",
        access: edit,
        description: `${PATCHLIKE} Lists such as \`photos\` are replaced as a whole. In \`details\`, only the languages and fields you send change.`,
        body: updateApartmentBody,
        fields: apartmentFields,
        example: {
          price: 4100,
          details: [{ lang: "fr", title: "Suite Olive" }],
        },
        returns: "`message` and `apartment`",
      },
      {
        method: "put",
        path: "/apartments/:id/draft",
        title: "Save changes without publishing",
        access: edit,
        description:
          "Takes the same fields as changing an apartment, and replaces the last draft. Guests keep seeing the published version. Only the fields that differ from it are kept.",
        body: updateApartmentBody,
        fields: apartmentFields,
        example: { price: 4100 },
        returns: "`message` and `draft`, which is `null` when nothing differs",
      },
      {
        method: "post",
        path: "/apartments/:id/draft/publish",
        title: "Publish the draft",
        access: edit,
        returns: "`message` and `apartment`",
        errors: {
          400: "An area, amenity or photo in it was deleted meanwhile",
          404: "There is no draft",
        },
      },
      {
        method: "delete",
        path: "/apartments/:id/draft",
        title: "Discard the draft",
        access: edit,
        returns: "`message`",
      },
      {
        method: "put",
        path: "/apartments/order",
        title: "Order the apartments in the app",
        access: edit,
        body: orderApartmentsBody,
        fields: { ids: "Apartment ids, in the order the app shows them" },
        example: { ids: [ID] },
        returns: "`message`",
      },
      {
        method: "delete",
        path: "/apartments/:id",
        title: "Delete an apartment",
        access: edit,
        returns: "`message`",
        errors: { 409: "It has upcoming bookings. Hide it instead" },
      },
    ],
  },
  {
    name: "Areas",
    endpoints: list(
      "/areas",
      "an area",
      "Areas",
      areaBody,
      areaBody.partial(),
      {
        name: { ar: "التجمع الخامس", en: "Fifth Settlement", fr: "Cinquième" },
        city: { ar: "القاهرة الجديدة", en: "New Cairo" },
      },
      "Some apartments are in it. Move them first, or hide it",
    ),
  },
  {
    name: "Amenities",
    endpoints: list(
      "/amenities",
      "an amenity",
      "Amenities",
      amenityBody,
      amenityBody.partial(),
      { name: { ar: "مسبح", en: "Pool", fr: "Piscine" }, icon: "pool" },
      "",
    ),
  },
  {
    name: "Photos",
    endpoints: [
      {
        method: "post",
        path: "/images",
        title: "Upload a photo",
        access: ["content:edit"],
        description:
          "Then send its `imageId` in an apartment, a car or the app's content.",
        files: { image: { description: "Up to 10 MB", required: true } },
        status: 201,
        returns: "`imageId` and `url`",
        errors: { 413: "The photo is larger than 10 MB" },
      },
      {
        method: "get",
        path: "/images/:id",
        title: "A photo",
        access: "public",
        returns: "The photo itself, as WebP",
      },
    ],
  },
  {
    name: "Cars",
    description:
      "Each car is one real car, so it can have one rental at a time. Times are on a clock in Cairo.",
    endpoints: [
      {
        method: "get",
        path: "/cars",
        title: "Cars for the app",
        access: "public",
        query: getCarsQuery,
        fields: { pickUp: "With `dropOff`: only cars that are free" },
        example: {
          service: "with_driver",
          pickUp: "2026-12-24T10:00",
          dropOff: "2026-12-27T10:00",
        },
        returns: "A list of cars",
        localized: true,
      },
      {
        method: "get",
        path: "/cars/:id",
        title: "One car",
        access: "public",
        returns: "The car, without its plate",
        localized: true,
      },
      {
        method: "get",
        path: "/cars/:id/availability",
        title: "Periods when the car is taken",
        access: "public",
        returns: "`busy`, a list of periods",
      },
      {
        method: "get",
        path: "/cars/:id/quote",
        title: "Price a rental",
        access: "public",
        query: quoteCarQuery,
        fields: {
          airport: "`true` when the car is delivered to or left at the airport",
        },
        example: {
          service: "with_driver",
          pickUp: "2026-12-24T10:00",
          dropOff: "2026-12-27T10:00",
          airport: "true",
        },
        returns: "`days`, `dayPrice`, `subtotal`, `airportFee` and `total`",
        errors: { 409: "The car isn't free at this time" },
      },
      {
        method: "get",
        path: "/cars/manage",
        title: "The fleet",
        access: plan,
        returns:
          "Every car in every language, with `withGuestNow` and `bookingsThisMonth`",
      },
      {
        method: "post",
        path: "/cars",
        title: "Add a car",
        access: edit,
        body: createCarBody,
        fields: {
          typeId: "From `GET /api/car-types/manage`",
          plate: "Guests see it shortly before pick-up",
          priceWithDriver:
            "Whole EGP per day. Without a price, the service isn't offered",
          priceSelfDrive:
            "Whole EGP per day. Without a price, the service isn't offered",
          includes: "What the price includes",
          photoIds: "Upload each with `POST /api/images` first",
        },
        example: {
          name: { ar: "مرسيدس S-Class", en: "Mercedes S-Class" },
          typeId: ID,
          modelYear: 2025,
          seats: 4,
          description: { ar: "سيدان فاخرة", en: "Luxury sedan" },
          plate: "ABC 1234",
          priceWithDriver: 9000,
          includes: [{ ar: "التأمين", en: "Insurance", fr: "Assurance" }],
          photoIds: [ID],
        },
        status: 201,
        returns: "The car",
        errors: { 400: "A field, or the type or a photo, isn't valid" },
      },
      {
        method: "put",
        path: "/cars/:id",
        title: "Change a car",
        access: edit,
        description: `${PATCHLIKE} Texts and lists are replaced as a whole.`,
        body: updateCarBody,
        example: { priceSelfDrive: 7000, visible: true },
        returns: "The car",
      },
      {
        method: "delete",
        path: "/cars/:id",
        title: "Delete a car",
        access: edit,
        returns: "`message`",
        errors: { 409: "It has upcoming bookings. Hide it instead" },
      },
      {
        method: "get",
        path: "/cars/:id/blocks",
        title: "Blocked dates of a car",
        access: plan,
        returns: "A list of current and future blocks",
      },
      {
        method: "post",
        path: "/cars/:id/blocks",
        title: "Block dates of a car",
        access: plan,
        body: createCarBlockBody,
        fields: { to: "The first day the car is free again" },
        example: {
          from: "2026-12-24",
          to: "2026-12-26",
          reason: "maintenance",
          note: "Yearly service",
        },
        status: 201,
        returns: "The block",
        errors: { 409: "The car is taken in this period" },
      },
      {
        method: "delete",
        path: "/cars/:id/blocks/:blockId",
        title: "Free blocked dates of a car",
        access: plan,
        returns: "`message`",
      },
    ],
  },
  {
    name: "Car types",
    endpoints: list(
      "/car-types",
      "a car type",
      "Car types",
      carTypeBody,
      carTypeBody.partial(),
      { name: { ar: "سيدان", en: "Sedan", fr: "Berline" } },
      "Some cars have it. Move them first, or hide it",
    ),
  },
  {
    name: "Drivers",
    endpoints: [
      {
        method: "get",
        path: "/drivers",
        title: "List the drivers",
        access: plan,
        returns:
          "Each driver with `tripsThisMonth` and `status`: `available`, `on_trip` or `inactive`",
      },
      {
        method: "post",
        path: "/drivers",
        title: "Add a driver",
        access: plan,
        body: driverBody,
        example: {
          name: "Karim Mahmoud",
          phone: "+20 100 000 0000",
          licenceValidUntil: "2028-05-31",
          rating: 4.8,
        },
        status: 201,
        returns: "The driver",
      },
      {
        method: "put",
        path: "/drivers/:id",
        title: "Change a driver",
        access: plan,
        description: PATCHLIKE,
        body: driverBody.partial(),
        example: { active: false },
        returns: "The driver",
      },
      {
        method: "delete",
        path: "/drivers/:id",
        title: "Delete a driver",
        access: plan,
        returns: "`message`",
        errors: { 409: "They have trips. Make them inactive instead" },
      },
    ],
  },
  {
    name: "Favorites and reviews",
    endpoints: [
      {
        method: "get",
        path: "/favorites",
        title: "My saved apartments",
        access: "guest",
        returns: "A list of apartments",
        localized: true,
      },
      {
        method: "put",
        path: "/favorites/:apartmentId",
        title: "Save an apartment",
        access: "guest",
        returns: "`favorite`: `true`",
      },
      {
        method: "delete",
        path: "/favorites/:apartmentId",
        title: "Remove a saved apartment",
        access: "guest",
        returns: "`favorite`: `false`",
      },
      {
        method: "get",
        path: "/apartments/:id/reviews",
        title: "Published reviews of an apartment",
        access: "public",
        query: getApartmentReviewsQuery,
        example: { sort: "newest", page: 1 },
        returns: "The averages, `page`, `pages` and `reviews`",
      },
      {
        method: "get",
        path: "/reviews/manage",
        title: "Reviews for the dashboard",
        access: ["content:edit"],
        query: manageReviewsQuery,
        example: { tab: "pending", page: 1 },
        returns:
          "`pending`, `summary`, `topRated`, `total`, `page`, `pages` and `reviews`",
      },
      {
        method: "patch",
        path: "/reviews/manage/:id",
        title: "Publish, hide or answer a review",
        access: ["content:edit"],
        description: PATCHLIKE,
        body: updateReviewBody,
        example: { status: "published", reply: "Thank you for your stay" },
        returns: "The review",
      },
    ],
  },
];
