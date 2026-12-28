# Royal Renting Server

An Express and TypeScript API for the Royal Rent app and its dashboard: guest and staff sign-in, onboarding screens and apartments.

## Requirements

- Node.js and npm
- MongoDB, running locally or available through a connection URI

## Setup

Install dependencies:

```bash
npm install
```

Copy `.env.example` to `.env` and fill it in. `.env` is ignored by Git and must never be committed. On a hosting service, add the same variables in its settings before deploying.

| Variable | Description | Default |
| --- | --- | --- |
| `PORT` | HTTP port for the API | `3000` |
| `DB_URI` | MongoDB connection URI | `mongodb://localhost:27017/myapp` |
| `JWT_SECRET` | Long random secret that signs sessions. **Required**, the server doesn't start without it | none |
| `TRUST_PROXY_HOPS` | Number of proxies in front of the server, so sign-in limits see each visitor's own address | `1` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Account that sends emails. Without a host, emails are printed to the console in development and refused when `NODE_ENV=production` | port `587` |
| `EMAIL_FROM` | Sender of the emails | `Royal Rent <no-reply@localhost>` |
| `STAFF_PASSWORD_URL` | Dashboard page where staff choose a password; `?token=` is added to it | `http://localhost:5173/set-password` |

Create the first system admin, then follow the printed instructions to choose a password:

```bash
npm run create-admin -- admin@example.com "Admin name"
```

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

## Calling the API from a client

The server enables Express CORS middleware with its default settings. Call the API directly using the server's reachable address, for example:

```text
http://localhost:3000/api/preferences/onboarding
```

When testing from a phone or emulator, replace `localhost` with an address that the device can reach. Do not route requests through a public CORS proxy such as `corsproxy.io`; it is not part of this project and may block requests independently of this API.

## API

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/` | Root greeting (`Hello, World!`) |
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
| `POST` | `/api/staff` | `settings:manage`: invite a member |
| `POST` | `/api/staff/:id/invite` | `settings:manage`: send the invitation again |
| `PATCH` | `/api/staff/:id` | `settings:manage`: change name, role or status |
| `POST` | `/api/preferences/onboarding` | `content:edit`: add an onboarding item |
| `GET` | `/api/preferences/onboarding` | Retrieve the onboarding items |
| `GET` | `/api/preferences/onboarding/:lang` | Retrieve an onboarding item by language |
| `DELETE` | `/api/preferences/onboarding/:id` | `content:edit`: delete one onboarding item by its subdocument ID |
| `POST` | `/api/apartments` | `listings:edit`: create an apartment |
| `GET` | `/api/apartments` | Retrieve all apartments |
| `GET` | `/api/apartments/page?page=1` | Retrieve apartments 10 per page |
| `GET` | `/api/apartments/filter` | Filter apartments by price and area |
| `GET` | `/api/apartments/:id` | Retrieve an apartment by ID |
| `PUT` | `/api/apartments/:id` | `listings:edit`: update an apartment by ID |
| `DELETE` | `/api/apartments/:id` | `listings:edit`: delete an apartment by ID |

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

`remember` keeps the session for 30 days without use instead of 12 hours. Permissions by role are in `src/config/roles.ts`, and match the "Team and permissions" page.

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

The `X-Locale` header is required and can contain any language code, such as `en`, `ar`, or `fr`. Each onboarding item stores one language, so adding another language means creating another item with that language code. The server appends it to the existing preferences document, or creates one if none exists. Each item receives a MongoDB subdocument `_id`; use that ID to delete the item later.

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

Returns the onboarding items array. If no preferences document exists, the API responds with `404 Not Found`.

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

Create an apartment with a localized details object:

```http
POST /api/apartments
Authorization: Bearer <accessToken>
Content-Type: application/json
X-Locale: en
```

```json
{
  "longitude": 31.2357,
  "latitude": 30.0444,
  "reviews": [],
  "area": 120,
  "guestCapacity": 4,
  "baths": 2,
  "bedrooms": 3,
  "price": 250,
  "details": {
    "title": "Downtown apartment",
    "about": "A furnished apartment near the city center.",
    "address": "Cairo, Egypt",
    "amenities": ["Wi-Fi", "Air conditioning"],
    "rules": ["No smoking"]
  }
}
```

The optional `X-Locale` header defaults to `en`. It determines the `lang` stored in the apartment details object.

Example success response:

```json
{
  "message": "Apartment created successfully",
  "apartment": {
    "_id": "APARTMENT_ID",
    "longitude": 31.2357,
    "latitude": 30.0444,
    "area": 120,
    "guestCapacity": 4,
    "baths": 2,
    "bedrooms": 3,
    "price": 250,
    "details": [
      {
        "lang": "en",
        "title": "Downtown apartment",
        "address": "Cairo, Egypt"
      }
    ]
  }
}
```

### List and paginate apartments

```http
GET /api/apartments
GET /api/apartments/page?page=2
```

Pagination returns 10 apartments per page. If `page` is omitted or is not a positive integer, the API starts at page 1.

### Filter apartments

```http
GET /api/apartments/filter?minPrice=100&maxPrice=300&minArea=80&maxArea=150
```

Supported query parameters:

| Parameter | Filter |
| --- | --- |
| `minPrice` | Minimum apartment price, inclusive |
| `maxPrice` | Maximum apartment price, inclusive |
| `minArea` | Minimum apartment area, inclusive |
| `maxArea` | Maximum apartment area, inclusive |

### Get or delete an apartment

```http
GET /api/apartments/:id
DELETE /api/apartments/:id
Authorization: Bearer <accessToken>
```

If no apartment matches the supplied ID, the API responds with `404 Not Found`.

## Project scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Run the TypeScript server with Nodemon |
| `npm run build` | Compile TypeScript into `dist/` |
| `npm run start` | Run the compiled server from `dist/` |
| `npm run create-admin` | Create the first system admin |
| `npm test` | Run the automated test suite. The first run downloads MongoDB for the tests |