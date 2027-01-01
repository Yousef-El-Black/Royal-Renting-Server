# Royal Renting Server

An Express and TypeScript API for the Royal Rent app and its dashboard: guest and staff sign-in, onboarding screens, apartments, bookings, the calendar, car rentals, guest accounts, reviews, notifications, reports and app content.

## Requirements

- Node.js and npm
- MySQL 8 or MariaDB 10.6 or newer, with an empty database

## Setup

Install dependencies:

```bash
npm install
```

Copy `.env.example` to `.env` and fill it in. `.env` is ignored by Git and must never be committed. On a hosting service, add the same variables in its settings before deploying.

| Variable | Description | Default |
| --- | --- | --- |
| `PORT` | HTTP port for the API | `3000` |
| `DB_HOST`, `DB_PORT` | Address of the MySQL server. Hostinger fills in all the `DB_` variables when it creates the database | `127.0.0.1`, `3306` |
| `DB_NAME`, `DB_USER`, `DB_PASSWORD` | The database and the account that uses it. The account must be allowed to create and change tables | `royal_renting`, `root`, none |
| `JWT_SECRET` | Long random secret that signs sessions. **Required**, the server doesn't start without it | none |
| `DATA_ENCRYPTION_KEY` | Long random secret that encrypts ID photos. Keep a copy: the photos can't be opened without it. Until it is set, guests can't upload an ID and the check-in guide doesn't wait for one | none |
| `TRUST_PROXY_HOPS` | Number of proxies in front of the server, so sign-in limits see each visitor's own address | `1` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Account that sends emails. Without a host, emails are printed to the console in development and refused when `NODE_ENV=production` | port `587` |
| `EMAIL_FROM` | Sender of the emails | `Royal Rent <no-reply@localhost>` |
| `ADMIN_EMAIL`, `ADMIN_NAME` | First system admin. While there is no active one, the server emails this person a link to choose a password when it starts. Needs the SMTP account. Ignored once an admin has joined | none, `System admin` |
| `STAFF_PASSWORD_URL` | Dashboard page where staff choose a password; `?token=` is added to it | `https://royal-renting-dashboard.vercel.app/set-password` |

Create the first system admin, then open the printed link to choose a password. The link opens the dashboard at `STAFF_PASSWORD_URL`:

```bash
npm run create-admin -- admin@example.com "Admin name"
```

Without a command line on the hosting, set `ADMIN_EMAIL`, `ADMIN_NAME` and the SMTP account instead, then restart the server. The link arrives by email. If it expires or the email fails, restart the server to get a new one.

Start the development server:

```bash
npm run dev
```

Build and run the compiled server:

```bash
npm run build
npm run start
```

The API is mounted at `/api`. The root path (`/`) responds with `Hello, World!`.

## Database

Everything is in MySQL, photos included. The tables are described in `src/models`, with [Drizzle ORM](https://orm.drizzle.team). When the server starts, it creates the tables or brings them up to date by running the files in `drizzle/`.

After changing a table in `src/models`, write the file that updates it, and commit both:

```bash
npm run migration -- --name what_changed
```

## Connect the dashboard

1. The published dashboard is already the default. For another one, set `STAFF_PASSWORD_URL` on the server to the dashboard's address followed by `/set-password`, such as `https://dashboard.example.com/set-password`. Invitations and password links open there.
2. Build the dashboard with `VITE_API_URL` set to the server's address followed by `/api`, such as `https://api.example.com/api`.
3. Open `/api/health` on the server. It answers `200` with `"database": "connected"` when the server can be used, and `503` until the database is reachable. The server keeps trying to connect.
4. Create the first admin as above. In production, signing in needs the SMTP account, because the code arrives by email.

When a setting is missing in production, the server's log says so at startup.

## Calling the API from a client

The server enables Express CORS middleware with its default settings. Call the API directly using the server's reachable address, for example:

```text
http://localhost:3000/api/preferences/onboarding
```

When testing from a phone or emulator, replace `localhost` with an address that the device can reach. Do not route requests through a public CORS proxy such as `corsproxy.io`; it is not part of this project and may block requests independently of this API.

## API reference

[docs/API.md](docs/API.md) lists every endpoint: who can call it, each field with its type and whether it's required, an example, the answer and the errors. A running server shows the same at `/api/docs`, where each endpoint can be tried, and `/api/docs/openapi.json` can be imported into Postman.

Both come from the checks that the server runs on each request, so fields and limits stay correct. For a new endpoint, add an entry in `src/docs` and run `npm run docs`. A test fails when an endpoint has no entry or `docs/API.md` is out of date.

## Languages

The app can have any number of languages. Arabic and English are always needed; the rest are optional.

1. Turn the language on in the dashboard's settings by its two-letter code: `PUT /api/content/manage/settings` with `"languages": { "ar": true, "en": true, "fr": true }`.
2. Send its texts next to the others wherever a text has languages, as in `{ "ar": "الزمالك", "en": "Zamalek", "fr": "Zamalek" }`. An apartment takes one more item in `details`, with `"lang": "fr"`.
3. `GET /api/content/texts/manage?tab=untranslated` lists the app's texts that still miss a language.

`GET /api/languages` lists the languages for the app's language screen, each with its name and `direction` (`rtl` or `ltr`). The app sends the chosen one in `X-Locale`. A text without a translation is shown in English, and so is every text when the language isn't on.

Automatic messages are written in the language that the guest saved, or wholly in English until that message is translated. The words in Excel and PDF files are in Arabic or English only.

## API

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/` | Root greeting (`Hello, World!`) |
| `GET` | `/api/health` | Whether the server reaches its database |
| `POST` | `/api/auth/guest/code` | Email a 4-digit code to a guest |
| `POST` | `/api/auth/guest/verify` | Sign a guest in with the code |
| `POST` | `/api/auth/staff/login` | Check a staff password and email a 6-digit code |
| `POST` | `/api/auth/staff/verify` | Finish staff sign-in with the code |
| `POST` | `/api/auth/staff/forgot-password` | Email a password reset link |
| `POST` | `/api/auth/staff/set-password` | Accept an invitation or reset a password |
| `POST` | `/api/auth/refresh` | Get new tokens |
| `POST` | `/api/auth/logout` | End the session |
| `GET`, `PATCH` | `/api/guests/me` | Guest: read or update the profile |
| `GET` | `/api/staff/me` | Staff: read my account and permissions |
| `GET` | `/api/staff`, `/api/staff/roles` | `settings:manage`: list the team or the roles |
| `POST` | `/api/staff/roles` | `settings:manage`: add a role, `{ "name": "Reception", "permissions": ["bookings:manage"] }` |
| `PATCH`, `DELETE` | `/api/staff/roles/:id` | `settings:manage`: change or delete an added role |
| `POST` | `/api/staff` | `settings:manage`: invite a member |
| `POST` | `/api/staff/:id/invite` | `settings:manage`: send the invitation again |
| `PATCH` | `/api/staff/:id` | `settings:manage`: change name, role or status |
| `POST` | `/api/preferences/onboarding` | `content:edit`: add an onboarding item |
| `GET` | `/api/preferences/onboarding` | Retrieve the onboarding items |
| `GET` | `/api/preferences/onboarding/:lang` | Retrieve an onboarding item by language |
| `DELETE` | `/api/preferences/onboarding/:id` | `content:edit`: delete one onboarding item by its subdocument ID |
| `PUT` | `/api/preferences/onboarding/:id` | `content:edit`: change a screen's text, image, order or visibility |
| `GET` | `/api/apartments/search` | Search with filters, order, pages and total |
| `GET` | `/api/apartments/:id/quote` | Price a stay for chosen dates |
| `GET` | `/api/apartments/:id/availability?from=&to=` | Nights that are taken, for the date picker |
| `GET` | `/api/apartments/manage`, `/api/apartments/manage/:id` | `listings:edit`: full data, including hidden apartments |
| `PUT` | `/api/apartments/order` | `listings:edit`: save the order in the app (`{ "ids": [] }`) |
| `PUT`, `DELETE` | `/api/apartments/:id/draft` | `listings:edit`: save changes without publishing, or discard them |
| `POST` | `/api/apartments/:id/draft/publish` | `listings:edit`: publish the draft |
| `GET` | `/api/areas`, `/api/amenities` | Lists for the app's search and filters |
| `GET` | `/api/areas/manage`, `/api/amenities/manage` | `listings:edit`: full lists, including hidden items |
| `POST`, `PUT`, `DELETE` | `/api/areas`, `/api/amenities` | `listings:edit`: manage the lists |
| `POST` | `/api/images` | `content:edit`: upload a photo in the `image` field, up to 10 MB |
| `GET` | `/api/images/:id` | A photo, as WebP |
| `POST` | `/api/apartments` | `listings:edit`: create an apartment |
| `GET` | `/api/apartments` | Retrieve all apartments |
| `GET` | `/api/apartments/page?page=1` | Retrieve apartments 10 per page |
| `GET` | `/api/apartments/filter` | Filter apartments by price and area |
| `GET` | `/api/apartments/:id` | Retrieve an apartment by ID |
| `PUT` | `/api/apartments/:id` | `listings:edit`: update an apartment by ID |
| `DELETE` | `/api/apartments/:id` | `listings:edit`: delete an apartment by ID |

Bookings and cars have their own tables under [Bookings](#bookings) and [Cars](#cars). Favorites, reviews, ID documents and accounts are under [Guests](#guests), messages under [Notifications](#notifications), money under [Payments and reports](#payments-and-reports), and the app's screens and texts under [App content](#app-content).

## Signing in

Protected endpoints need `Authorization: Bearer <accessToken>`. An access token lasts 15 minutes. Before it expires, send the refresh token to `/api/auth/refresh` and store **both** tokens from the answer, because each refresh token works once.

### Guest

```http
POST /api/auth/guest/code      { "email": "name@email.com" }
POST /api/auth/guest/verify    { "email": "name@email.com", "code": "4719" }
```

`X-Locale: ar` sends the email in Arabic. A code lasts 10 minutes, allows 5 attempts, and can be sent again after 60 seconds, up to 10 times a day. A `429` answer to `/guest/code` includes `retryAfterSeconds` when one of these limits is hit. A wrong code returns `400` with `attemptsLeft`.

`verify` returns `accessToken`, `refreshToken`, `expiresInSeconds` and `guest`. When `guest.profileComplete` is `false`, show the "One last step" screen and save it with `PATCH /api/guests/me` (`fullName`, `phone`, `nationality`, `language`, `offersOptIn`).

### Staff

```http
POST /api/auth/staff/login     { "email": "...", "password": "...", "remember": true }
POST /api/auth/staff/verify    { "challengeToken": "...", "code": "471902" }
```

`remember` keeps the session for 30 days without use instead of 12 hours. The four original roles are in `src/config/roles.ts`, match the "Team and permissions" page, and can't be changed. A member's `role` is one of their names, or the id of an added role.

The app design's welcome screens, with drafts, are now part of [App content](#app-content). These older endpoints still work, but the dashboard's "Welcome screens" page doesn't change them.

### Add an onboarding item

```http
POST /api/preferences/onboarding
Authorization: Bearer <accessToken>
Content-Type: application/json
X-Locale: fr
```

Request body:

```json
{
  "image": "https://example.com/onboarding.png",
  "title": "Welcome",
  "desc": "Welcome to Royal Renting"
}
```

The `X-Locale` header is required and can contain any language code, such as `en`, `ar`, or `fr`. Each onboarding item stores one language, so adding another language means creating another item with that language code. Each item receives an `_id`; use that ID to delete the item later.

Example response body:

```json
{
  "_id": "PREFERENCE_DOCUMENT_ID",
  "onboarding": [
    {
      "_id": "ONBOARDING_ITEM_ID",
      "lang": "fr",
      "image": "https://example.com/onboarding.png",
      "title": "Welcome",
      "desc": "Welcome to Royal Renting"
    }
  ]
}
```

The response status is `201 Created` when a preferences document is created and `200 OK` when an item is appended to an existing document.

### Get onboarding items

```http
GET /api/preferences/onboarding
```

Returns every onboarding item, for the dashboard. `GET /api/preferences/onboarding?lang=en` returns the visible screens of one language in order, for the app. If no preferences document exists, the API responds with `404 Not Found`.

### Delete an onboarding item

```http
DELETE /api/preferences/onboarding/:id
Authorization: Bearer <accessToken>
```

Replace `:id` with the onboarding item's `_id` from the POST response (not the preferences document's `_id`). Only the matching array item is removed; the preferences document and other onboarding items are retained.

Success response:

```json
{
  "message": "Onboarding item deleted successfully"
}
```

If no onboarding item has that ID, the API responds with `404 Not Found`.

## Apartments

Guests get texts in the language of `X-Locale`. They never get the address, the exact position (it is rounded to about 1 km) or the Wi-Fi details. Staff read those from `/api/apartments/manage`.

### Create or update an apartment

```http
POST /api/apartments
Authorization: Bearer <accessToken>
Content-Type: application/json
```

```json
{
  "longitude": 31.4322,
  "latitude": 30.0187,
  "areaId": "AREA_ID",
  "area": 140,
  "guestCapacity": 4,
  "baths": 2,
  "bedrooms": 2,
  "price": 3900,
  "weekendPrice": 4500,
  "weekendNights": [5, 6],
  "minStay": 1,
  "seasonalPrices": [
    { "name": "New Year", "from": "2026-12-30", "to": "2027-01-02", "price": 5500 }
  ],
  "photos": [
    { "imageId": "IMAGE_ID", "room": "living_room", "caption": { "ar": "", "en": "Main living room" } }
  ],
  "amenityIds": ["AMENITY_ID"],
  "details": [
    { "lang": "en", "title": "Olive Suite", "about": "...", "address": "Building 31", "rules": ["No smoking"] },
    { "lang": "ar", "title": "جناح أوليف" }
  ],
  "checkInGuide": { "wifiName": "RoyalRent_31", "wifiPassword": "..." },
  "visible": true,
  "featured": false,
  "guestFavourite": false,
  "bookingsPaused": false
}
```

- `area` is the size in m²; `areaId` is the neighbourhood.
- Required: `longitude`, `latitude`, `area`, `guestCapacity`, `baths`, `bedrooms`, `price` and `details` with an address.
- `details` can also be one object, saved in the language of `X-Locale`.
- Upload photos first with `POST /api/images`. The first photo is the cover, `room` is `living_room`, `bedroom`, `kitchen`, `bathroom` or `other`.
- `weekendNights` counts from Sunday = 0, so `[5, 6]` is Friday and Saturday. Seasonal dates include the first and last night, and seasons can't overlap.
- `PUT /api/apartments/:id` accepts the same fields and changes only those that are sent. Lists such as `photos` are replaced as a whole.
- `PUT /api/apartments/:id/draft` accepts the same fields without publishing them. `POST /api/apartments/:id/draft/publish` publishes the draft, and `DELETE /api/apartments/:id/draft` discards it. `GET /api/apartments/manage/:id` returns it in `draft`.

### Search

```http
GET /api/apartments/search?areaId=...&guests=2&minPrice=1500&maxPrice=6000&bedrooms=2&amenities=ID1,ID2&sort=price_asc&page=1&limit=10
```

| Parameter | Meaning |
| --- | --- |
| `q` | Text in the apartment, area or city name |
| `areaId`, `amenities` | Area, and amenities that must all be present |
| `minPrice`, `maxPrice` | Normal night price |
| `minArea`, `maxArea` | Size in m² |
| `bedrooms` | Exact number; `4` means 4 or more |
| `checkIn`, `checkOut` | Only apartments that are free for these dates |
| `guests`, `minRating`, `featured` | Capacity, rating, and `true` for "Top picks" |
| `sort` | `recommended`, `price_asc`, `price_desc`, `rating`, or `nearest` with `lat` and `lng` |

Returns `{ total, page, pages, apartments }`. `GET /api/apartments` and `/filter` accept the same filters and return a plain list, and `/page?page=2` returns 10 apartments per page.

### Price a stay

```http
GET /api/apartments/:id/quote?checkIn=2026-12-24&checkOut=2026-12-27&guests=2
```

Returns the price of each night, the `subtotal`, the `serviceFee` and the `total`. It applies the booking rules, the capacity and paused bookings, and returns `409` when a night is taken.

## Bookings

Dates are plain days in Cairo, such as `2026-12-24`. The check-out day is not a booked night, so another guest can arrive on it.

1. The app creates a booking. Its nights are held and its status is `awaiting_payment` until `holdExpiresAt` (30 minutes by default). A guest can have 3 unpaid bookings at a time.
2. When the payment is confirmed, the status becomes `confirmed` and a door code is created. Online payment isn't connected yet, so staff confirm payments from the dashboard.
3. Without a payment, the booking becomes `expired` and its nights are free again. This also applies to unpaid bookings that staff create.

Two bookings can't take the same night, even when they arrive at the same moment: the database accepts each night of an apartment once, and the second request gets `409`.

### App

These need a guest's token. A guest sees only their own bookings.

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/bookings` | Book: `{ apartmentId, checkIn, checkOut, adults }` |
| `GET` | `/api/bookings?tab=upcoming` | My bookings: `upcoming`, `past` or `cancelled` |
| `GET` | `/api/bookings/:id` | One booking |
| `GET` | `/api/bookings/:id/guide` | Address, Wi-Fi and door code. `409` with `availableAt` before it opens |
| `GET` | `/api/bookings/:id/cancellation` | The fee and refund if the guest cancels now |
| `POST` | `/api/bookings/:id/cancel` | Cancel an unpaid booking at once, or ask to cancel a paid one (`202`) |
| `POST` | `/api/bookings/:id/changes/preview` | Price new dates: `{ "type": "extend", "checkOut" }` or `{ "type": "dates", "checkIn", "checkOut" }` |
| `POST` | `/api/bookings/:id/changes` | Ask for these dates |
| `PATCH` | `/api/bookings/:id/guests` | Change the number of guests |

Nights that were already booked keep their price when dates change. If the new dates cost more, the approved change waits for the difference to be paid and holds the extra nights meanwhile. If they cost less, the difference is recorded as a refund.

### Dashboard

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET`, `POST` | `/api/bookings/manage` | List and search bookings, or add one from a phone call |
| `GET` | `/api/bookings/manage/:id` | Full booking with its activity |
| `POST` | `/api/bookings/manage/:id/confirm-payment` | Record a payment |
| `POST` | `/api/bookings/manage/:id/cancel` | Cancel. A paid booking needs `refunds:approve` |
| `POST` | `/api/bookings/manage/:id/changes` | Change the dates |
| `POST` | `/api/bookings/manage/:id/send-guide` | Open the check-in guide now |
| `PUT` | `/api/bookings/manage/:id/door-code` | Create a door code, or set one |
| `GET` | `/api/bookings/manage/changes` | Requests to extend, change dates or cancel |
| `POST` | `/api/bookings/manage/changes/:id/approve`, `/decline`, `/confirm-payment` | Answer a request, or record the payment of its difference |
| `GET` | `/api/calendar?from=&to=` | Bookings and blocked dates of every apartment |
| `POST` | `/api/calendar/blocks` | Block dates: `{ apartmentId, from, to, reason }`, where `to` is the first free day |
| `DELETE` | `/api/calendar/blocks/:id` | Free blocked dates |
| `GET`, `PUT` | `/api/booking-rules` | Read the rules, or change them with `settings:manage` |
| `GET` | `/api/booking-rules/changes?page=1` | Change log. Needs `settings:manage` |
| `GET` | `/api/booking-rules/exceptions` | Apartments with their own times or minimum stay. Needs `settings:manage` |

A block's `reason` is `maintenance`, `website_booking`, `owner_stay` or `other`. Bookings made on the website don't arrive here by themselves: block their dates with `website_booking`.

Refunds are recorded with the status `pending`. The money isn't sent back automatically yet.

### Booking rules

The dashboard can change all of these: `checkInTime`, `checkOutTime`, `guideHoursBefore`, `minStay`, `maxStay`, `maxDaysAhead`, `paymentMinutes`, `serviceFee`, `freeCancelHours`, `lateCancelNights`, `autoRefund`, `changeHours`, `extendUntilTime`, `autoApproveExtensions`, `requireId`, `autoPublishReviews`, `arrivalReminderHours`, `checkoutReminderTime` and `reviewRequestDays`, and for cars `carMinDays`, `carHoursFrom`, `carHoursTo` (`00:00` is midnight), `airportFee`, `driverDetailsHours`, `carFreeCancelHours` and `carLateCancelDays`. `earlyCheckIn`, `lateCheckOut`, `refundDaysFrom`, `refundDaysTo`, `idReviewHours`, `supportFrom` and `supportTo` only tell guests what to expect. The defaults come from the "Times and rules" page. An apartment's own check-in guide times win over the general ones.

## Cars

Each car in the fleet is one real car, so it can have one rental at a time. Send pick-up and drop-off as the time on a clock in Cairo, such as `2026-12-24T10:00`. Answers contain full timestamps.

A rental is priced per started day of 24 hours. The airport fee is added once when the car is delivered to or left at the airport.

### App

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/car-types` | Types for the filter: sedan, SUV |
| `GET` | `/api/cars?typeId=&service=&pickUp=&dropOff=` | Cars. With both times, only the cars that are free |
| `GET` | `/api/cars/:id` | One car |
| `GET` | `/api/cars/:id/availability` | Periods when the car is taken |
| `GET` | `/api/cars/:id/quote?service=&pickUp=&dropOff=&airport=true` | Price a rental |
| `POST` | `/api/car-bookings` | Guest: book a car |
| `GET` | `/api/car-bookings?tab=upcoming` | Guest: `upcoming`, `past` or `cancelled` |
| `GET` | `/api/car-bookings/:id` | Guest: one booking |
| `GET` | `/api/car-bookings/:id/cancellation` | Guest: the fee and refund if they cancel now |
| `POST` | `/api/car-bookings/:id/cancel` | Guest: cancel an unpaid booking at once, or ask to cancel a paid one (`202`) |

```json
{
  "carId": "CAR_ID",
  "service": "with_driver",
  "pickUp": "2026-12-24T10:00",
  "dropOff": "2026-12-27T10:00",
  "from": { "type": "apartment" },
  "to": { "type": "airport", "text": "Cairo International Airport · Terminal 3" },
  "apartmentBookingId": "BOOKING_ID"
}
```

- `service` is `with_driver` or `self_drive`. Self-drive also needs `"hasLicence": true`.
- A place is `apartment`, `airport` or `address`. `apartment` uses the linked apartment booking, which must be confirmed. The other two need `text`.
- The driver's name and phone and the plate are `null` until `detailsAvailableAt`, 2 hours before pick-up by default.

### Dashboard

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/cars/manage` | The fleet, with this month's bookings and cars that are out now |
| `POST`, `PUT`, `DELETE` | `/api/cars`, `/api/cars/:id` | `listings:edit`: manage cars |
| `GET`, `POST` | `/api/cars/:id/blocks` | Read or block dates: `{ from, to, reason }`, where `to` is the first free day |
| `DELETE` | `/api/cars/:id/blocks/:blockId` | Free blocked dates |
| `GET`, `POST`, `PUT`, `DELETE` | `/api/car-types/manage`, `/api/car-types` | `listings:edit`: manage car types |
| `GET`, `POST`, `PUT`, `DELETE` | `/api/drivers` | Manage drivers |
| `GET`, `POST` | `/api/car-bookings/manage` | List and search bookings, or add one from a phone call |
| `GET` | `/api/car-bookings/manage/:id` | Full booking |
| `POST` | `/api/car-bookings/manage/:id/confirm-payment` | Record a payment |
| `GET` | `/api/car-bookings/manage/:id/drivers` | Drivers, and who is free for this trip |
| `PUT` | `/api/car-bookings/manage/:id/driver` | Assign: `{ driverId, plate, sendDetailsAutomatically }` |
| `POST` | `/api/car-bookings/manage/:id/send-driver` | Show the driver to the guest now |
| `POST` | `/api/car-bookings/manage/:id/cancel` | Cancel, or approve a guest's request. A paid booking needs `refunds:approve` |
| `POST` | `/api/car-bookings/manage/:id/decline-cancellation` | Decline a guest's request, with a `reason` |

The list's tabs are `all`, `awaiting_payment`, `needs_driver`, `confirmed`, `in_progress`, `completed`, `cancel_requested` and `cancelled`.

A block's `reason` is `maintenance`, `outside_booking` or `other`.

## Guests

### App

All of these need a guest's token, except reading reviews.

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/favorites` | Saved apartments |
| `PUT`, `DELETE` | `/api/favorites/:apartmentId` | Save or remove an apartment |
| `GET` | `/api/apartments/:id/reviews?sort=newest` | Published reviews: `newest`, `highest`, `lowest` or `photos` |
| `POST` | `/api/bookings/:id/review` | Review a stay after check-out: `rating`, `liked`, `text`, and up to 5 `photos` as a form |
| `GET` | `/api/guests/me/id` | ID status: `not_uploaded`, `pending`, `accepted` or `declined` with a reason |
| `POST` | `/api/guests/me/id` | Upload an ID as a form: `type`, `front`, and `back` for a national ID |
| `PUT` | `/api/guests/me/photo` | Change the profile photo, in the `image` field |
| `DELETE` | `/api/guests/me` | Delete the account. Upcoming bookings must be cancelled first |

`liked` is a list of `cleanliness`, `location`, `quietness`, `communication` and `appliances`.

The check-in guide opens only after the ID is accepted, unless staff send it themselves or turn off `requireId`. A booking says so with `idRequired`.

Deleting an account removes the person's details, ID, favorites and reviews. Their bookings stay without a name, for accounting.

### Dashboard

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/guests/manage?tab=&q=` | `bookings:manage`: accounts: `all`, `new`, `returning` or `blocked` |
| `GET`, `PATCH` | `/api/guests/manage/:id` | `bookings:manage`: profile. Change details, `notes` or `status` |
| `DELETE` | `/api/guests/manage/:id` | `settings:manage`: delete, with the guest's name in `confirmName` |
| `GET` | `/api/id-documents?tab=pending` | `ids:review`: `pending`, `accepted` or `declined` |
| `GET` | `/api/id-documents/:id/photos/front` | `ids:review`: a decrypted photo, `front` or `back` |
| `POST` | `/api/id-documents/:id/accept`, `/decline` | `ids:review`: decide. Send the document's `uploadedAt`, and a `reason` to decline |
| `GET` | `/api/reviews/manage?tab=pending` | `content:edit`: `pending`, `published` or `hidden`, with the rating breakdown |
| `PATCH` | `/api/reviews/manage/:id` | `content:edit`: change the `status` to `published` or `hidden`, or write a `reply` |

## Notifications

Guests see notifications in the app's list, and some also arrive by email. A job on the server runs every minute: it sends what is due and tries a failed email up to 5 times. Each event is sent once, even if the server restarts. The server has to stay running for messages to leave on time.

Push notifications on the phone aren't connected yet.

### App

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/notifications?page=1` | My notifications and the number of `unread` ones |
| `POST` | `/api/notifications/read` | Mark all as read, or only `{ "ids": [] }` |

`opens` says what a tap opens: a `screen`, and the `id` it needs. The switches are in `notifications` on `/api/guests/me`: `bookingUpdates`, `checkInReminder`, `checkInGuide` and `email`. Offers use `offersOptIn`.

### Dashboard

All of these need `content:edit`.

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/notifications/messages` | Automatic messages, with their texts, switches and variables |
| `PATCH` | `/api/notifications/messages/:key` | Change the texts, or turn `app` or `email` on and off |
| `DELETE` | `/api/notifications/messages/:key` | Restore the original texts |
| `POST` | `/api/notifications/messages/:key/test` | Send a test to my email: `{ "language": "ar" }` |
| `GET` | `/api/notifications/audience?audience=offers` | How many guests a notification would reach |
| `GET`, `POST` | `/api/notifications/campaigns` | History, or write a new notification |
| `DELETE` | `/api/notifications/campaigns/:id` | Cancel one that is still scheduled |

```json
{
  "title": { "ar": "رأس السنة في التجمع", "en": "New Year in New Cairo" },
  "body": { "ar": "احجز الآن", "en": "Book now" },
  "audience": "offers",
  "opens": { "screen": "search" },
  "sendAt": "2026-12-29T17:00:00Z"
}
```

`audience` is `offers` (guests who accept offers), `upcoming` (guests with a stay ahead) or `selected` with `guestIds`. Written only in Arabic, it reaches only the guests who use Arabic. Written in English too, it also reaches guests whose language is missing. Without `sendAt` it leaves within a minute.

The original texts are in `src/config/messages.ts`.

## Payments and reports

Every payment and refund has its own number, such as `PM-10042`. A cancelled booking's refund is `refund_pending` until staff send the money and mark it as sent. Only then does it lower the net revenue.

### App

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/reports/visits` | Send once when the app opens: `{ "deviceId": "", "platform": "ios" }`. Send it again with `"viewed": true` when the guest opens an apartment or a car |

`deviceId` is a random value that the app makes on first use and keeps. Without these calls, the report's first two steps and the share of iPhone and Android stay at 0.

### Dashboard

| Method | Endpoint | Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/api/reports/overview` | any staff | The home page. Parts that need another permission are `null` |
| `GET` | `/api/payments?tab=all&q=&page=1` | `payments:view` | Tabs: `all`, `successful`, `pending`, `refunds` |
| `GET` | `/api/payments/:number/receipt` | `payments:view` | Receipt as a PDF |
| `POST` | `/api/payments/refunds/:id/sent` | `refunds:approve` | Mark a refund as sent |
| `GET` | `/api/reports` | `payments:view` | Revenue, nights, steps to payment, sources, methods and devices |
| `GET` | `/api/reports/report.pdf` | `payments:view` | The full report |
| `GET` | `/api/reports/occupancy.pdf` | `bookings:manage` or `payments:view` | Occupancy of each apartment |
| `GET` | `/api/reports/bookings.xlsx` | `bookings:manage` or `payments:view` | Bookings made in the period |
| `GET` | `/api/reports/payments.xlsx` | `payments:view` | Payments and refunds |
| `GET` | `/api/reports/guests.xlsx` | `bookings:manage` | All guest accounts |

Add `?period=week`, `month` (the default), `quarter`, `year`, or `custom` with `from` and `to`. Files are in Arabic with `X-Locale: ar`, and in English otherwise.

## App content

The dashboard can change the app's screens, texts and settings without a new version of the app.

### App

Both need no sign-in and follow `X-Locale`.

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/content` | Everything the app needs when it opens: `home`, `welcome`, `emptyScreens`, `search`, `houseRules`, `faq`, `policies`, `identity`, `settings` and `whatsappMessage` |
| `GET` | `/api/content/texts` | Every word of the app, by its key |
| `POST` | `/api/guests/me/accept-policies` | `{ "version": 2 }`, the version the guest has read |

Hidden sections, and home sections outside their dates, are left out. An `image` or a logo that is `null` means the app uses its own.

Ask the guest to accept the policies when `policies.version` is above the `policiesVersion` in `/api/guests/me`. Show the update screen when `settings.version.required` is on and the app is older than the version there. In maintenance mode, booking answers `503` with the message to show.

### Dashboard

All of these need `content:edit`, except `settings`, which needs `settings:manage`.

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/content/manage/:key` | The page's `content` (the draft, if there is one) and what is `published` |
| `PUT` | `/api/content/manage/:key` | Save the whole page as a draft. `settings` and `messaging` are live at once |
| `POST` | `/api/content/manage/:key/publish` | Publish the draft |
| `DELETE` | `/api/content/manage/:key/draft` | Drop the draft |
| `GET` | `/api/content/manage/:key/original` | The original content, for "Restore original" |
| `GET` | `/api/content/rule-values` | The values that texts can use, with what they show now |

`:key` is `home`, `welcome`, `emptyScreens`, `search`, `houseRules`, `faq`, `policies`, `identity`, `settings` or `messaging`. The fields and the original content are in `src/config/content.ts`. Upload a photo with `POST /api/images` first, then send its `imageId`.

Texts, questions and policies can use values such as `{freeCancelHours}` and `{checkInTime}`. They follow "Times and rules" when it changes.

### The app's texts

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/content/texts/import` | Load the list from the app's code. Needs `settings:manage` |
| `GET` | `/api/content/texts/manage?tab=all&section=&q=&page=1` | Tabs: `all`, `untranslated`, `edited` |
| `PATCH` | `/api/content/texts/manage/:key` | Change `ar`, `en` or any other language, as a draft |
| `POST` | `/api/content/texts/publish` | Publish every edited text |
| `POST` | `/api/content/texts/restore` | Back to the original words, as drafts: `{ "keys": [] }` |

The list starts empty. Import it once the app's keys are ready, and again with each new version. Texts that staff changed are kept.

```json
{
  "texts": [
    {
      "key": "booking.book",
      "section": "booking",
      "name": "Book button",
      "place": "Apartment page",
      "ar": "احجز الآن",
      "en": "Book now"
    }
  ]
}
```

`section` is `welcome`, `home`, `apartment`, `booking`, `stays`, `cars`, `account`, `errors` or `buttons`.

## Project scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Run the TypeScript server with Nodemon |
| `npm run build` | Compile TypeScript into `dist/` |
| `npm run start` | Run the compiled server from `dist/` |
| `npm run create-admin` | Create the first system admin |
| `npm run docs` | Write `docs/API.md` from `src/docs` |
| `npm test` | Run the automated test suite. Needs a MySQL or MariaDB server: `DB_HOST`, `DB_PORT`, `DB_USER` and `DB_PASSWORD` say where, and each test file creates and deletes a database of its own |