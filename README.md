# Royal Renting Server

An Express and TypeScript API for managing Royal Renting preferences. The API supports adding and retrieving onboarding items, and deleting an individual item by its subdocument ID.

## Requirements

- Node.js and npm
- MongoDB, running locally or available through a connection URI

## Setup

Install dependencies:

```bash
npm install
```

Set environment variables in a `.env` file or in your shell:

| Variable | Description | Default |
| --- | --- | --- |
| `PORT` | HTTP port for the API | `3000` |
| `DB_URI` | MongoDB connection URI | `mongodb://localhost:27017/myapp` |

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
| `POST` | `/api/preferences/onboarding` | Add an onboarding item |
| `GET` | `/api/preferences/onboarding` | Retrieve the onboarding items |
| `GET` | `/api/preferences/onboarding/:lang` | Retrieve an onboarding item by language |
| `DELETE` | `/api/preferences/onboarding/:id` | Delete one onboarding item by its subdocument ID |
| `POST` | `/api/apartments` | Create an apartment |
| `GET` | `/api/apartments` | Retrieve all apartments |
| `GET` | `/api/apartments/page?page=1` | Retrieve apartments 10 per page |
| `GET` | `/api/apartments/filter` | Filter apartments by price and area |
| `GET` | `/api/apartments/:id` | Retrieve an apartment by ID |
| `DELETE` | `/api/apartments/:id` | Delete an apartment by ID |

### Add an onboarding item

```http
POST /api/preferences/onboarding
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
```

If no apartment matches the supplied ID, the API responds with `404 Not Found`.

## Project scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Run the TypeScript server with Nodemon |
| `npm run build` | Compile TypeScript into `dist/` |
| `npm run start` | Run the compiled server from `dist/` |
| `npm test` | Run the automated test suite |