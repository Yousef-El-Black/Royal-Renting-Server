# API reference

Written by `npm run docs` from `src/docs`. Change it there, not here. The running server shows the same reference at `/api/docs`, where every endpoint can be tried.

- Send `Authorization: Bearer <accessToken>` where an endpoint needs signing in.
- `X-Locale` is the language of the answer, such as `ar`, `en` or `fr`. One that the app doesn't offer gets English.
- Days look like `2026-12-24`, prices are whole EGP, and ids are 24 characters long.
- Errors have a `message` to show, and `errors` with each `field` when some fields aren't valid.

- [Signing in](#signing-in)
- [Guest account](#guest-account)
- [Guests in the dashboard](#guests-in-the-dashboard)
- [Team and roles](#team-and-roles)
- [Apartments](#apartments)
- [Areas](#areas)
- [Amenities](#amenities)
- [Photos](#photos)
- [Cars](#cars)
- [Car types](#car-types)
- [Drivers](#drivers)
- [Favorites and reviews](#favorites-and-reviews)
- [My bookings](#my-bookings)
- [Bookings in the dashboard](#bookings-in-the-dashboard)
- [Calendar](#calendar)
- [Booking rules](#booking-rules)
- [My car bookings](#my-car-bookings)
- [Car bookings in the dashboard](#car-bookings-in-the-dashboard)
- [Server](#server)
- [Languages](#languages)
- [App content](#app-content)
- [The app's texts](#the-apps-texts)
- [Notifications](#notifications)
- [Payments](#payments)
- [Reports](#reports)
- [Older onboarding screens](#older-onboarding-screens)

## Signing in

Guests sign in with a code sent to their email. Staff use a password, and then a code.

### Email a 4-digit code to a guest

`POST /api/auth/guest/code`

**Who can call it:** Anyone, without signing in.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `email` | text | yes |  |

**Example**

```http
POST /api/auth/guest/code
X-Locale: ar
Content-Type: application/json

{
  "email": "guest@example.com"
}
```

**Answer:** `200`. `message`, `expiresInSeconds` and `resendAfterSeconds`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `429`: Sent too soon or too many times. See `retryAfterSeconds`
- `502`: The email could not be sent

### Sign a guest in with the code

`POST /api/auth/guest/verify`

**Who can call it:** Anyone, without signing in.

Creates the account on the first sign-in, in the language of `X-Locale`. When `guest.profileComplete` is false, ask for the name and phone and save them with `PATCH /api/guests/me`.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `email` | text | yes |  |
| `code` | text | yes |  |

**Example**

```http
POST /api/auth/guest/verify
Content-Type: application/json

{
  "email": "guest@example.com",
  "code": "4719"
}
```

**Answer:** `200`. `accessToken` (15 minutes), `refreshToken` and `expiresInSeconds`, and `guest`.

**Errors**

- `400`: Wrong or expired code. A wrong one includes `attemptsLeft`
- `403`: The account is blocked
- `429`: Too many codes or attempts. Try again later

### Check a staff password and email a 6-digit code

`POST /api/auth/staff/login`

**Who can call it:** Anyone, without signing in.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `email` | text | yes |  |
| `password` | text | yes | At least 1 characters |
| `remember` | `true` or `false` |  | Keeps the session for 30 days without use, not 12 hours. `false` when left out |

**Example**

```http
POST /api/auth/staff/login
X-Locale: ar
Content-Type: application/json

{
  "email": "staff@example.com",
  "password": "a long password",
  "remember": true
}
```

**Answer:** `200`. `challengeToken`, to send with the code, and `expiresInSeconds` and `resendAfterSeconds`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Incorrect email or password
- `429`: Too many codes or attempts. Try again later

### Finish staff sign-in with the code

`POST /api/auth/staff/verify`

**Who can call it:** Anyone, without signing in.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `challengeToken` | text | yes | From `/api/auth/staff/login`. At least 1 characters |
| `code` | text | yes |  |

**Example**

```http
POST /api/auth/staff/verify
Content-Type: application/json

{
  "challengeToken": "CHALLENGE_TOKEN",
  "code": "471902"
}
```

**Answer:** `200`. `accessToken` (15 minutes), `refreshToken` and `expiresInSeconds`, and `staff` with its `permissions`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: The challenge has expired
- `429`: Too many codes or attempts. Try again later

### Email a password reset link

`POST /api/auth/staff/forgot-password`

**Who can call it:** Anyone, without signing in.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `email` | text | yes |  |

**Example**

```http
POST /api/auth/staff/forgot-password
Content-Type: application/json

{
  "email": "staff@example.com"
}
```

**Answer:** `200`. The same `message` whether the email belongs to staff or not.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `429`: Too many codes or attempts. Try again later

### Accept an invitation or reset a password

`POST /api/auth/staff/set-password`

**Who can call it:** Anyone, without signing in.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `token` | text | yes | The `token` in the link of the email. At least 1 characters |
| `password` | text | yes | At least 10 characters. At least 10 characters |

**Example**

```http
POST /api/auth/staff/set-password
Content-Type: application/json

{
  "token": "TOKEN_FROM_THE_LINK",
  "password": "a long password"
}
```

**Answer:** `200`. `message`. Then sign in.

**Errors**

- `400`: The link has expired
- `429`: Too many codes or attempts. Try again later

### Get new tokens

`POST /api/auth/refresh`

**Who can call it:** Anyone, without signing in.

Store both tokens from the answer, because each refresh token works once.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `refreshToken` | text | yes | At least 1 characters |

**Example**

```http
POST /api/auth/refresh
Content-Type: application/json

{
  "refreshToken": "REFRESH_TOKEN"
}
```

**Answer:** `200`. `accessToken` (15 minutes), `refreshToken` and `expiresInSeconds`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: The session has ended. Sign in again

### End the session

`POST /api/auth/logout`

**Who can call it:** Anyone, without signing in.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `refreshToken` | text | yes | At least 1 characters |

**Example**

```http
POST /api/auth/logout
Content-Type: application/json

{
  "refreshToken": "REFRESH_TOKEN"
}
```

**Answer:** `200`. `message`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`

## Guest account

### My profile

`GET /api/guests/me`

**Who can call it:** A signed-in guest.

**Example**

```http
GET /api/guests/me
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `id`, `email`, `fullName`, `phone`, `nationality`, `language`, `offersOptIn`, `notifications`, `photoId`, `policiesVersion` and `profileComplete`.

**Errors**

- `401`: Not signed in, or signed out since

### Update my profile

`PATCH /api/guests/me`

**Who can call it:** A signed-in guest.

Send only the fields that change.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `fullName` | text |  | 2 to 100 characters |
| `phone` | text |  |  |
| `nationality` | text |  | Up to 60 characters |
| `language` | text |  | The language of notifications and emails. One of `GET /api/languages` |
| `offersOptIn` | `true` or `false` |  | Accepts offers and news |
| `notifications` | object |  | The switches of the app's notification settings |
| `notifications.bookingUpdates` | `true` or `false` |  |  |
| `notifications.checkInReminder` | `true` or `false` |  |  |
| `notifications.checkInGuide` | `true` or `false` |  |  |
| `notifications.email` | `true` or `false` |  |  |

**Example**

```http
PATCH /api/guests/me
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "fullName": "Ahmed Hussein",
  "phone": "+20 100 000 0000",
  "nationality": "Egyptian",
  "language": "ar",
  "offersOptIn": true,
  "notifications": {
    "email": true
  }
}
```

**Answer:** `200`. The profile.

**Errors**

- `400`: A field isn't valid, or the app isn't in this language
- `401`: Not signed in, or signed out since

### Change my photo

`PUT /api/guests/me/photo`

**Who can call it:** A signed-in guest.

**Photos in the form**

- `image` (required): Up to 10 MB

**Example**

```http
PUT /api/guests/me/photo
Authorization: Bearer ACCESS_TOKEN
Content-Type: multipart/form-data
```

**Answer:** `200`. The profile, with the new `photoId`.

**Errors**

- `401`: Not signed in, or signed out since
- `413`: The photo is larger than 10 MB

### Accept the policies

`POST /api/guests/me/accept-policies`

**Who can call it:** A signed-in guest.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `version` | whole number | yes | `policies.version` from `GET /api/content`. At least 1 |

**Example**

```http
POST /api/guests/me/accept-policies
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "version": 1
}
```

**Answer:** `200`. The profile, with the new `policiesVersion`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `409`: The policies have changed since. Show them again

### Delete my account

`DELETE /api/guests/me`

**Who can call it:** A signed-in guest.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `reason` | `not_using`, `another_account`, `other` |  |  |

**Example**

```http
DELETE /api/guests/me
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "reason": "not_using"
}
```

**Answer:** `200`. `message`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `409`: There are upcoming bookings. Cancel them first

### Status of my ID

`GET /api/guests/me/id`

**Who can call it:** A signed-in guest.

**Example**

```http
GET /api/guests/me/id
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `status`: `not_uploaded`, `pending`, `accepted` or `declined` with a reason.

**Errors**

- `401`: Not signed in, or signed out since

### Upload my ID

`POST /api/guests/me/id`

**Who can call it:** A signed-in guest.

**Form fields**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `type` | `national_id`, `passport` | yes |  |

**Photos in the form**

- `front` (required): The front, or the passport page
- `back`: The back. Required for a national ID

**Example**

```http
POST /api/guests/me/id
Authorization: Bearer ACCESS_TOKEN
Content-Type: multipart/form-data
```

**Answer:** `201`. The new status.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `409`: The ID is already verified
- `413`: A photo is larger than 10 MB
- `503`: `DATA_ENCRYPTION_KEY` isn't set on the server

## Guests in the dashboard

### List and search guests

`GET /api/guests/manage`

**Who can call it:** Staff with `bookings:manage`.

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `tab` | `all`, `new`, `returning`, `blocked` |  | `all` when left out |
| `q` | text |  | Text to search for. Up to 100 characters |
| `page` | whole number |  | At least 1. `1` when left out |

**Example**

```http
GET /api/guests/manage?tab=all&q=ahmed&page=1
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `stats`, `total`, `page`, `pages` and `guests`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### One guest

`GET /api/guests/manage/:id`

**Who can call it:** Staff with `bookings:manage`.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
GET /api/guests/manage/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. The profile, with bookings and notes.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

### Change a guest, or block them

`PATCH /api/guests/manage/:id`

**Who can call it:** Staff with `bookings:manage`.

Send only the fields that change.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `fullName` | text |  | 2 to 100 characters |
| `phone` | text |  |  |
| `nationality` | text |  | Up to 60 characters |
| `notes` | text |  | Only staff see them. Up to 2000 characters |
| `status` | `active`, `blocked` |  |  |

**Example**

```http
PATCH /api/guests/manage/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "notes": "Prefers a high floor",
  "status": "active"
}
```

**Answer:** `200`. The guest.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

### Delete a guest

`DELETE /api/guests/manage/:id`

**Who can call it:** Staff with `settings:manage`.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `confirmName` | text | yes | The guest's full name, or their email without a name |

**Example**

```http
DELETE /api/guests/manage/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "confirmName": "Ahmed Hussein"
}
```

**Answer:** `200`. `message`.

**Errors**

- `400`: The name doesn't match
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: There are upcoming bookings

### ID documents to review

`GET /api/id-documents`

**Who can call it:** Staff with `ids:review`.

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `tab` | `pending`, `accepted`, `declined` |  | `pending` when left out |
| `page` | whole number |  | At least 1. `1` when left out |

**Example**

```http
GET /api/id-documents?tab=pending&page=1
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `pending`, `total`, `page`, `pages` and `documents`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### A photo of an ID

`GET /api/id-documents/:id/photos/:side`

**Who can call it:** Staff with `ids:review`.

**In the path**

- `id`: The `_id` of the item
- `side`: `front` or `back`

**Example**

```http
GET /api/id-documents/65f1c0ffee0000000000a001/photos/{side}
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. The photo itself, as WebP.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

### Accept an ID

`POST /api/id-documents/:id/accept`

**Who can call it:** Staff with `ids:review`.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `uploadedAt` | date and time | yes | The document's own `uploadedAt`, which proves that you saw its latest photos |

**Example**

```http
POST /api/id-documents/65f1c0ffee0000000000a001/accept
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "uploadedAt": "2026-12-24T10:00:00.000Z"
}
```

**Answer:** `200`. The document.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: The guest uploaded it again since. Open it again

### Decline an ID

`POST /api/id-documents/:id/decline`

**Who can call it:** Staff with `ids:review`.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `reason` | text | yes | The guest reads it. 1 to 500 characters |
| `uploadedAt` | date and time | yes | The document's own `uploadedAt`, which proves that you saw its latest photos |

**Example**

```http
POST /api/id-documents/65f1c0ffee0000000000a001/decline
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "uploadedAt": "2026-12-24T10:00:00.000Z",
  "reason": "The photo isn't clear"
}
```

**Answer:** `200`. The document.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: The guest uploaded it again since. Open it again

## Team and roles

### My staff account

`GET /api/staff/me`

**Who can call it:** Any signed-in staff member.

**Example**

```http
GET /api/staff/me
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `id`, `name`, `email`, `role`, `permissions` and `status`.

**Errors**

- `401`: Not signed in, or signed out since

### List the team

`GET /api/staff`

**Who can call it:** Staff with `settings:manage`.

**Example**

```http
GET /api/staff
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. A list of members.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Invite a member

`POST /api/staff`

**Who can call it:** Staff with `settings:manage`.

Emails them a link to choose a password, valid for 7 days.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `name` | text | yes | 2 to 100 characters |
| `email` | text | yes |  |
| `role` | text | yes | A `role` from `GET /api/staff/roles` |

**Example**

```http
POST /api/staff
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "name": "Sara Ali",
  "email": "sara@example.com",
  "role": "bookings_manager"
}
```

**Answer:** `201`. The member.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `409`: The email already belongs to a member

### Send the invitation again

`POST /api/staff/:id/invite`

**Who can call it:** Staff with `settings:manage`.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
POST /api/staff/65f1c0ffee0000000000a001/invite
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `message`.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: The member has already joined

### Change a member

`PATCH /api/staff/:id`

**Who can call it:** Staff with `settings:manage`.

Send only the fields that change.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `name` | text |  | 2 to 100 characters |
| `role` | text |  | A `role` from `GET /api/staff/roles` |
| `status` | `active`, `disabled` |  |  |

**Example**

```http
PATCH /api/staff/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "role": "accountant",
  "status": "active"
}
```

**Answer:** `200`. The member.

**Errors**

- `400`: You can't change your own role or status
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

### List the roles

`GET /api/staff/roles`

**Who can call it:** Staff with `settings:manage`.

**Example**

```http
GET /api/staff/roles
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. Each `role`, its `permissions`, and the `name` of those you added.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Add a role

`POST /api/staff/roles`

**Who can call it:** Staff with `settings:manage`.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `name` | text | yes | 2 to 50 characters |
| `permissions` | list of `bookings:manage`, `refunds:approve`, `doorCodes:create`, `ids:review`, `payments:view`, `listings:edit`, `content:edit`, `settings:manage` | yes | At least 1 items |

**Example**

```http
POST /api/staff/roles
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "name": "Reception",
  "permissions": [
    "bookings:manage"
  ]
}
```

**Answer:** `201`. The role.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `409`: There is already a role with this name

### Change an added role

`PATCH /api/staff/roles/:id`

**Who can call it:** Staff with `settings:manage`.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `name` | text |  | 2 to 50 characters |
| `permissions` | list of `bookings:manage`, `refunds:approve`, `doorCodes:create`, `ids:review`, `payments:view`, `listings:edit`, `content:edit`, `settings:manage` |  | At least 1 items |

**Example**

```http
PATCH /api/staff/roles/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "permissions": [
    "bookings:manage",
    "ids:review"
  ]
}
```

**Answer:** `200`. The role.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: There is already a role with this name

### Delete an added role

`DELETE /api/staff/roles/:id`

**Who can call it:** Staff with `settings:manage`.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
DELETE /api/staff/roles/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `message`.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: Some members still have it. See `members`

## Apartments

Guests never get the address, the exact position (it is rounded to about 1 km) or the Wi-Fi details. Staff read those from `/api/apartments/manage`.

### Search apartments

`GET /api/apartments/search`

**Who can call it:** Anyone, without signing in.

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `q` | text |  | Text in the apartment, area or city name, in any language. Up to 100 characters |
| `areaId` | id |  |  |
| `minPrice` | number |  | Normal night price. At least 0 |
| `maxPrice` | number |  | Normal night price. At least 0 |
| `minArea` | number |  | Size in m². At least 0 |
| `maxArea` | number |  | Size in m². At least 0 |
| `bedrooms` | whole number |  | Exact number. `4` means 4 or more. At least 0 |
| `guests` | whole number |  | At least this capacity. At least 0 |
| `minRating` | number |  | 0 to 5 |
| `amenities` | text |  | Ids with commas between them. All of them must be there |
| `featured` | `true`, `false` |  |  |
| `sort` | `recommended`, `price_asc`, `price_desc`, `rating`, `nearest` |  | `nearest` also needs `lat` and `lng` |
| `lat` | number |  | -90 to 90 |
| `lng` | number |  | -180 to 180 |
| `checkIn` | text |  | With `checkOut`: only apartments that are free |
| `checkOut` | text |  | A day in Cairo, such as 2026-12-24 |
| `page` | whole number |  | At least 1 |
| `limit` | whole number |  | 10 when left out, where the answer has pages. 1 to 50 |

**Example**

```http
GET /api/apartments/search?guests=2&minPrice=1500&maxPrice=6000&sort=price_asc&page=1&limit=10
X-Locale: ar
```

**Answer:** `200`. `total`, `page`, `pages` and `apartments`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`

### All apartments

`GET /api/apartments`

**Who can call it:** Anyone, without signing in.

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `q` | text |  | Text in the apartment, area or city name, in any language. Up to 100 characters |
| `areaId` | id |  |  |
| `minPrice` | number |  | Normal night price. At least 0 |
| `maxPrice` | number |  | Normal night price. At least 0 |
| `minArea` | number |  | Size in m². At least 0 |
| `maxArea` | number |  | Size in m². At least 0 |
| `bedrooms` | whole number |  | Exact number. `4` means 4 or more. At least 0 |
| `guests` | whole number |  | At least this capacity. At least 0 |
| `minRating` | number |  | 0 to 5 |
| `amenities` | text |  | Ids with commas between them. All of them must be there |
| `featured` | `true`, `false` |  |  |
| `sort` | `recommended`, `price_asc`, `price_desc`, `rating`, `nearest` |  | `nearest` also needs `lat` and `lng` |
| `lat` | number |  | -90 to 90 |
| `lng` | number |  | -180 to 180 |
| `checkIn` | text |  | With `checkOut`: only apartments that are free |
| `checkOut` | text |  | A day in Cairo, such as 2026-12-24 |
| `page` | whole number |  | At least 1 |
| `limit` | whole number |  | 10 when left out, where the answer has pages. 1 to 50 |

**Example**

```http
GET /api/apartments
X-Locale: ar
```

**Answer:** `200`. A plain list, with the same filters as the search.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`

### Filter apartments

`GET /api/apartments/filter`

**Who can call it:** Anyone, without signing in.

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `q` | text |  | Text in the apartment, area or city name, in any language. Up to 100 characters |
| `areaId` | id |  |  |
| `minPrice` | number |  | Normal night price. At least 0 |
| `maxPrice` | number |  | Normal night price. At least 0 |
| `minArea` | number |  | Size in m². At least 0 |
| `maxArea` | number |  | Size in m². At least 0 |
| `bedrooms` | whole number |  | Exact number. `4` means 4 or more. At least 0 |
| `guests` | whole number |  | At least this capacity. At least 0 |
| `minRating` | number |  | 0 to 5 |
| `amenities` | text |  | Ids with commas between them. All of them must be there |
| `featured` | `true`, `false` |  |  |
| `sort` | `recommended`, `price_asc`, `price_desc`, `rating`, `nearest` |  | `nearest` also needs `lat` and `lng` |
| `lat` | number |  | -90 to 90 |
| `lng` | number |  | -180 to 180 |
| `checkIn` | text |  | With `checkOut`: only apartments that are free |
| `checkOut` | text |  | A day in Cairo, such as 2026-12-24 |
| `page` | whole number |  | At least 1 |
| `limit` | whole number |  | 10 when left out, where the answer has pages. 1 to 50 |

**Example**

```http
GET /api/apartments/filter
X-Locale: ar
```

**Answer:** `200`. The same as `GET /api/apartments`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`

### Apartments, 10 per page

`GET /api/apartments/page`

**Who can call it:** Anyone, without signing in.

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `q` | text |  | Text in the apartment, area or city name, in any language. Up to 100 characters |
| `areaId` | id |  |  |
| `minPrice` | number |  | Normal night price. At least 0 |
| `maxPrice` | number |  | Normal night price. At least 0 |
| `minArea` | number |  | Size in m². At least 0 |
| `maxArea` | number |  | Size in m². At least 0 |
| `bedrooms` | whole number |  | Exact number. `4` means 4 or more. At least 0 |
| `guests` | whole number |  | At least this capacity. At least 0 |
| `minRating` | number |  | 0 to 5 |
| `amenities` | text |  | Ids with commas between them. All of them must be there |
| `featured` | `true`, `false` |  |  |
| `sort` | `recommended`, `price_asc`, `price_desc`, `rating`, `nearest` |  | `nearest` also needs `lat` and `lng` |
| `lat` | number |  | -90 to 90 |
| `lng` | number |  | -180 to 180 |
| `checkIn` | text |  | With `checkOut`: only apartments that are free |
| `checkOut` | text |  | A day in Cairo, such as 2026-12-24 |
| `page` | whole number |  | At least 1 |
| `limit` | whole number |  | 10 when left out, where the answer has pages. 1 to 50 |

**Example**

```http
GET /api/apartments/page?page=1
X-Locale: ar
```

**Answer:** `200`. A plain list.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`

### One apartment

`GET /api/apartments/:id`

**Who can call it:** Anyone, without signing in.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
GET /api/apartments/65f1c0ffee0000000000a001
X-Locale: ar
```

**Answer:** `200`. Texts, location, prices, photos, amenities, rating and check-in times.

**Errors**

- `404`: Not found

### Price a stay

`GET /api/apartments/:id/quote`

**Who can call it:** Anyone, without signing in.

**In the path**

- `id`: The `_id` of the item

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `checkIn` | text | yes | A day in Cairo, such as 2026-12-24 |
| `checkOut` | text | yes | A day in Cairo, such as 2026-12-24 |
| `guests` | whole number |  | At least 1. `1` when left out |

**Example**

```http
GET /api/apartments/65f1c0ffee0000000000a001/quote?checkIn=2026-12-24&checkOut=2026-12-27&guests=2
```

**Answer:** `200`. The price of each of the `nights`, `nightCount`, `subtotal`, `serviceFee` and `total`.

**Errors**

- `400`: The dates or guests break a rule. `message` says which
- `404`: Not found
- `409`: A night is taken, or the apartment isn't taking bookings

### Taken nights, for the date picker

`GET /api/apartments/:id/availability`

**Who can call it:** Anyone, without signing in.

**In the path**

- `id`: The `_id` of the item

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `from` | text | yes | A day in Cairo, such as 2026-12-24 |
| `to` | text | yes | Up to 400 days after `from` |

**Example**

```http
GET /api/apartments/65f1c0ffee0000000000a001/availability?from=2026-12-01&to=2027-01-01
```

**Answer:** `200`. `takenNights` and `bookingsPaused`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `404`: Not found

### Apartments for the dashboard

`GET /api/apartments/manage`

**Who can call it:** Staff with `listings:edit`.

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `q` | text |  | Text in the apartment, area or city name, in any language. Up to 100 characters |
| `areaId` | id |  |  |
| `minPrice` | number |  | Normal night price. At least 0 |
| `maxPrice` | number |  | Normal night price. At least 0 |
| `minArea` | number |  | Size in m². At least 0 |
| `maxArea` | number |  | Size in m². At least 0 |
| `bedrooms` | whole number |  | Exact number. `4` means 4 or more. At least 0 |
| `guests` | whole number |  | At least this capacity. At least 0 |
| `minRating` | number |  | 0 to 5 |
| `amenities` | text |  | Ids with commas between them. All of them must be there |
| `featured` | `true`, `false` |  |  |
| `sort` | `recommended`, `price_asc`, `price_desc`, `rating`, `nearest` |  | `nearest` also needs `lat` and `lng` |
| `lat` | number |  | -90 to 90 |
| `lng` | number |  | -180 to 180 |
| `checkIn` | text |  | With `checkOut`: only apartments that are free |
| `checkOut` | text |  | A day in Cairo, such as 2026-12-24 |
| `page` | whole number |  | At least 1 |
| `limit` | whole number |  | 10 when left out, where the answer has pages. 1 to 50 |
| `status` | `all`, `live`, `hidden` |  | `all` when left out |

**Example**

```http
GET /api/apartments/manage?status=hidden&page=1
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `counts`, `total`, `page`, `pages` and `apartments` with their full data.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### One apartment for the dashboard

`GET /api/apartments/manage/:id`

**Who can call it:** Staff with `listings:edit`.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
GET /api/apartments/manage/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. Its full data, in every language. With unpublished changes, `draft` has `savedBy`, `savedAt` and the `apartment` as it would be after publishing. Otherwise `draft` is `null`.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

### Add an apartment

`POST /api/apartments`

**Who can call it:** Staff with `listings:edit`.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `longitude` | number | yes | -180 to 180 |
| `latitude` | number | yes | -90 to 90 |
| `area` | number | yes | Size in m². Up to 10000 |
| `areaId` | id |  | The neighbourhood, from `GET /api/areas/manage` |
| `guestCapacity` | whole number | yes | 1 to 50 |
| `baths` | whole number | yes | 0 to 50 |
| `bedrooms` | whole number | yes | 0 to 50 |
| `price` | whole number | yes | Whole EGP for a normal night. Up to 10000000 |
| `weekendPrice` | whole number or null |  | Whole EGP. `null` means the normal price |
| `weekendNights` | list of whole number |  | Counted from Sunday = 0, so `[5, 6]` is Friday and Saturday. Up to 7 items |
| `minStay` | whole number |  | 1 to 90 |
| `seasonalPrices` | list of object |  | `from` and `to` are both included. Seasons can't overlap. Up to 50 items |
| `seasonalPrices[].name` | text | yes | 1 to 100 characters |
| `seasonalPrices[].from` | text | yes | A day in Cairo, such as 2026-12-24 |
| `seasonalPrices[].to` | text | yes | A day in Cairo, such as 2026-12-24 |
| `seasonalPrices[].price` | whole number | yes | Up to 10000000 |
| `seasonalPrices[].weekendPrice` | whole number or null |  |  |
| `photos` | list of object |  | In order; the first is the cover. Upload each with `POST /api/images` first. Up to 60 items |
| `photos[].imageId` | id | yes |  |
| `photos[].room` | `living_room`, `bedroom`, `kitchen`, `bathroom`, `other` |  | `other` when left out |
| `photos[].caption` | text in each language, as in `{ "ar", "en", "fr" }` |  | Up to 200 characters |
| `amenityIds` | list of id |  | From `GET /api/amenities/manage`. Up to 200 items |
| `details` | object or list of object | yes | A list with one item for each language. One object without `lang` is saved in the language of `X-Locale`. The first one needs an `address` |
| `details.lang` | text |  | A two-letter language code, such as ar, en or fr |
| `details.title` | text |  | Up to 150 characters |
| `details.about` | text |  | Up to 5000 characters |
| `details.address` | text |  | 1 to 500 characters |
| `details.rules` | list of text |  | Up to 50 items |
| `checkInGuide` | object |  | Its times win over the general rules. `null` follows the rules again |
| `checkInGuide.enabled` | `true` or `false` |  |  |
| `checkInGuide.wifiName` | text |  | Up to 100 characters |
| `checkInGuide.wifiPassword` | text |  | Up to 100 characters |
| `checkInGuide.checkInTime` | text or null |  | A time of day in Cairo, such as 14:00 |
| `checkInGuide.checkOutTime` | text or null |  | A time of day in Cairo, such as 14:00 |
| `checkInGuide.sendHoursBefore` | whole number or null |  |  |
| `visible` | `true` or `false` |  |  |
| `featured` | `true` or `false` |  |  |
| `guestFavourite` | `true` or `false` |  |  |
| `bookingsPaused` | `true` or `false` |  | Shows the apartment but takes no bookings |

**Example**

```http
POST /api/apartments
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "longitude": 31.4322,
  "latitude": 30.0187,
  "areaId": "65f1c0ffee0000000000a001",
  "area": 140,
  "guestCapacity": 4,
  "baths": 2,
  "bedrooms": 2,
  "price": 3900,
  "weekendPrice": 4500,
  "weekendNights": [
    5,
    6
  ],
  "minStay": 1,
  "seasonalPrices": [
    {
      "name": "New Year",
      "from": "2026-12-30",
      "to": "2027-01-02",
      "price": 5500
    }
  ],
  "photos": [
    {
      "imageId": "65f1c0ffee0000000000a001",
      "room": "living_room",
      "caption": {
        "ar": "غرفة المعيشة",
        "en": "Living room"
      }
    }
  ],
  "amenityIds": [
    "65f1c0ffee0000000000a001"
  ],
  "details": [
    {
      "lang": "en",
      "title": "Olive Suite",
      "about": "Two bedrooms near the mall",
      "address": "Building 31",
      "rules": [
        "No smoking"
      ]
    },
    {
      "lang": "ar",
      "title": "جناح أوليف"
    },
    {
      "lang": "fr",
      "title": "Suite Olive"
    }
  ],
  "checkInGuide": {
    "wifiName": "RoyalRent_31",
    "wifiPassword": "password"
  },
  "visible": true
}
```

**Answer:** `201`. `message` and `apartment`.

**Errors**

- `400`: A field, or an area, amenity or photo, isn't valid
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Change an apartment

`PUT /api/apartments/:id`

**Who can call it:** Staff with `listings:edit`.

Send only the fields that change. Lists such as `photos` are replaced as a whole. In `details`, only the languages and fields you send change.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `longitude` | number |  | -180 to 180 |
| `latitude` | number |  | -90 to 90 |
| `area` | number |  | Size in m². Up to 10000 |
| `areaId` | id |  | The neighbourhood, from `GET /api/areas/manage` |
| `guestCapacity` | whole number |  | 1 to 50 |
| `baths` | whole number |  | 0 to 50 |
| `bedrooms` | whole number |  | 0 to 50 |
| `price` | whole number |  | Whole EGP for a normal night. Up to 10000000 |
| `weekendPrice` | whole number or null |  | Whole EGP. `null` means the normal price |
| `weekendNights` | list of whole number |  | Counted from Sunday = 0, so `[5, 6]` is Friday and Saturday. Up to 7 items |
| `minStay` | whole number |  | 1 to 90 |
| `seasonalPrices` | list of object |  | `from` and `to` are both included. Seasons can't overlap. Up to 50 items |
| `seasonalPrices[].name` | text | yes | 1 to 100 characters |
| `seasonalPrices[].from` | text | yes | A day in Cairo, such as 2026-12-24 |
| `seasonalPrices[].to` | text | yes | A day in Cairo, such as 2026-12-24 |
| `seasonalPrices[].price` | whole number | yes | Up to 10000000 |
| `seasonalPrices[].weekendPrice` | whole number or null |  |  |
| `photos` | list of object |  | In order; the first is the cover. Upload each with `POST /api/images` first. Up to 60 items |
| `photos[].imageId` | id | yes |  |
| `photos[].room` | `living_room`, `bedroom`, `kitchen`, `bathroom`, `other` |  | `other` when left out |
| `photos[].caption` | text in each language, as in `{ "ar", "en", "fr" }` |  | Up to 200 characters |
| `amenityIds` | list of id |  | From `GET /api/amenities/manage`. Up to 200 items |
| `details` | object or list of object |  | A list with one item for each language. One object without `lang` is saved in the language of `X-Locale`. The first one needs an `address` |
| `details.lang` | text |  | A two-letter language code, such as ar, en or fr |
| `details.title` | text |  | Up to 150 characters |
| `details.about` | text |  | Up to 5000 characters |
| `details.address` | text |  | 1 to 500 characters |
| `details.rules` | list of text |  | Up to 50 items |
| `checkInGuide` | object |  | Its times win over the general rules. `null` follows the rules again |
| `checkInGuide.enabled` | `true` or `false` |  |  |
| `checkInGuide.wifiName` | text |  | Up to 100 characters |
| `checkInGuide.wifiPassword` | text |  | Up to 100 characters |
| `checkInGuide.checkInTime` | text or null |  | A time of day in Cairo, such as 14:00 |
| `checkInGuide.checkOutTime` | text or null |  | A time of day in Cairo, such as 14:00 |
| `checkInGuide.sendHoursBefore` | whole number or null |  |  |
| `visible` | `true` or `false` |  |  |
| `featured` | `true` or `false` |  |  |
| `guestFavourite` | `true` or `false` |  |  |
| `bookingsPaused` | `true` or `false` |  | Shows the apartment but takes no bookings |

**Example**

```http
PUT /api/apartments/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "price": 4100,
  "details": [
    {
      "lang": "fr",
      "title": "Suite Olive"
    }
  ]
}
```

**Answer:** `200`. `message` and `apartment`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

### Save changes without publishing

`PUT /api/apartments/:id/draft`

**Who can call it:** Staff with `listings:edit`.

Takes the same fields as changing an apartment, and replaces the last draft. Guests keep seeing the published version. Only the fields that differ from it are kept.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `longitude` | number |  | -180 to 180 |
| `latitude` | number |  | -90 to 90 |
| `area` | number |  | Size in m². Up to 10000 |
| `areaId` | id |  | The neighbourhood, from `GET /api/areas/manage` |
| `guestCapacity` | whole number |  | 1 to 50 |
| `baths` | whole number |  | 0 to 50 |
| `bedrooms` | whole number |  | 0 to 50 |
| `price` | whole number |  | Whole EGP for a normal night. Up to 10000000 |
| `weekendPrice` | whole number or null |  | Whole EGP. `null` means the normal price |
| `weekendNights` | list of whole number |  | Counted from Sunday = 0, so `[5, 6]` is Friday and Saturday. Up to 7 items |
| `minStay` | whole number |  | 1 to 90 |
| `seasonalPrices` | list of object |  | `from` and `to` are both included. Seasons can't overlap. Up to 50 items |
| `seasonalPrices[].name` | text | yes | 1 to 100 characters |
| `seasonalPrices[].from` | text | yes | A day in Cairo, such as 2026-12-24 |
| `seasonalPrices[].to` | text | yes | A day in Cairo, such as 2026-12-24 |
| `seasonalPrices[].price` | whole number | yes | Up to 10000000 |
| `seasonalPrices[].weekendPrice` | whole number or null |  |  |
| `photos` | list of object |  | In order; the first is the cover. Upload each with `POST /api/images` first. Up to 60 items |
| `photos[].imageId` | id | yes |  |
| `photos[].room` | `living_room`, `bedroom`, `kitchen`, `bathroom`, `other` |  | `other` when left out |
| `photos[].caption` | text in each language, as in `{ "ar", "en", "fr" }` |  | Up to 200 characters |
| `amenityIds` | list of id |  | From `GET /api/amenities/manage`. Up to 200 items |
| `details` | object or list of object |  | A list with one item for each language. One object without `lang` is saved in the language of `X-Locale`. The first one needs an `address` |
| `details.lang` | text |  | A two-letter language code, such as ar, en or fr |
| `details.title` | text |  | Up to 150 characters |
| `details.about` | text |  | Up to 5000 characters |
| `details.address` | text |  | 1 to 500 characters |
| `details.rules` | list of text |  | Up to 50 items |
| `checkInGuide` | object |  | Its times win over the general rules. `null` follows the rules again |
| `checkInGuide.enabled` | `true` or `false` |  |  |
| `checkInGuide.wifiName` | text |  | Up to 100 characters |
| `checkInGuide.wifiPassword` | text |  | Up to 100 characters |
| `checkInGuide.checkInTime` | text or null |  | A time of day in Cairo, such as 14:00 |
| `checkInGuide.checkOutTime` | text or null |  | A time of day in Cairo, such as 14:00 |
| `checkInGuide.sendHoursBefore` | whole number or null |  |  |
| `visible` | `true` or `false` |  |  |
| `featured` | `true` or `false` |  |  |
| `guestFavourite` | `true` or `false` |  |  |
| `bookingsPaused` | `true` or `false` |  | Shows the apartment but takes no bookings |

**Example**

```http
PUT /api/apartments/65f1c0ffee0000000000a001/draft
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "price": 4100
}
```

**Answer:** `200`. `message` and `draft`, which is `null` when nothing differs.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

### Publish the draft

`POST /api/apartments/:id/draft/publish`

**Who can call it:** Staff with `listings:edit`.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
POST /api/apartments/65f1c0ffee0000000000a001/draft/publish
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `message` and `apartment`.

**Errors**

- `400`: An area, amenity or photo in it was deleted meanwhile
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: There is no draft

### Discard the draft

`DELETE /api/apartments/:id/draft`

**Who can call it:** Staff with `listings:edit`.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
DELETE /api/apartments/65f1c0ffee0000000000a001/draft
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `message`.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

### Order the apartments in the app

`PUT /api/apartments/order`

**Who can call it:** Staff with `listings:edit`.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `ids` | list of id | yes | Apartment ids, in the order the app shows them. At least 1 items |

**Example**

```http
PUT /api/apartments/order
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "ids": [
    "65f1c0ffee0000000000a001"
  ]
}
```

**Answer:** `200`. `message`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Delete an apartment

`DELETE /api/apartments/:id`

**Who can call it:** Staff with `listings:edit`.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
DELETE /api/apartments/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `message`.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: It has upcoming bookings. Hide it instead

## Areas

### Areas for the app

`GET /api/areas`

**Who can call it:** Anyone, without signing in.

**Example**

```http
GET /api/areas
X-Locale: ar
```

**Answer:** `200`. A list with each `_id` and `name`, without the hidden ones.

### Areas for the dashboard

`GET /api/areas/manage`

**Who can call it:** Staff with `listings:edit`.

**Example**

```http
GET /api/areas/manage
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. A list with every language, and the hidden ones too.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Add an area

`POST /api/areas`

**Who can call it:** Staff with `listings:edit`.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `name` | text in each language, as in `{ "ar", "en", "fr" }` | yes | 1 to 100 characters |
| `city` | text in each language, as in `{ "ar", "en", "fr" }` | yes | 1 to 100 characters |
| `visible` | `true` or `false` |  |  |
| `sortOrder` | whole number |  | Its place in the list. Last when left out. At least 0 |

**Example**

```http
POST /api/areas
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "name": {
    "ar": "التجمع الخامس",
    "en": "Fifth Settlement",
    "fr": "Cinquième"
  },
  "city": {
    "ar": "القاهرة الجديدة",
    "en": "New Cairo"
  }
}
```

**Answer:** `201`. What was saved.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Change an area

`PUT /api/areas/:id`

**Who can call it:** Staff with `listings:edit`.

Send only the fields that change. A text is replaced as a whole, so send all its languages.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `name` | text in each language, as in `{ "ar", "en", "fr" }` |  | 1 to 100 characters |
| `city` | text in each language, as in `{ "ar", "en", "fr" }` |  | 1 to 100 characters |
| `visible` | `true` or `false` |  |  |
| `sortOrder` | whole number |  | At least 0 |

**Example**

```http
PUT /api/areas/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "name": {
    "ar": "التجمع الخامس",
    "en": "Fifth Settlement",
    "fr": "Cinquième"
  },
  "visible": true
}
```

**Answer:** `200`. What was saved.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

### Delete an area

`DELETE /api/areas/:id`

**Who can call it:** Staff with `listings:edit`.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
DELETE /api/areas/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `message`.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: Some apartments are in it. Move them first, or hide it

## Amenities

### Amenities for the app

`GET /api/amenities`

**Who can call it:** Anyone, without signing in.

**Example**

```http
GET /api/amenities
X-Locale: ar
```

**Answer:** `200`. A list with each `_id` and `name`, without the hidden ones.

### Amenities for the dashboard

`GET /api/amenities/manage`

**Who can call it:** Staff with `listings:edit`.

**Example**

```http
GET /api/amenities/manage
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. A list with every language, and the hidden ones too.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Add an amenity

`POST /api/amenities`

**Who can call it:** Staff with `listings:edit`.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `name` | text in each language, as in `{ "ar", "en", "fr" }` | yes | 1 to 100 characters |
| `icon` | text |  | Up to 100 characters |
| `visible` | `true` or `false` |  |  |
| `sortOrder` | whole number |  | Its place in the list. Last when left out. At least 0 |

**Example**

```http
POST /api/amenities
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "name": {
    "ar": "مسبح",
    "en": "Pool",
    "fr": "Piscine"
  },
  "icon": "pool"
}
```

**Answer:** `201`. What was saved.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Change an amenity

`PUT /api/amenities/:id`

**Who can call it:** Staff with `listings:edit`.

Send only the fields that change. A text is replaced as a whole, so send all its languages.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `name` | text in each language, as in `{ "ar", "en", "fr" }` |  | 1 to 100 characters |
| `icon` | text |  | Up to 100 characters |
| `visible` | `true` or `false` |  |  |
| `sortOrder` | whole number |  | At least 0 |

**Example**

```http
PUT /api/amenities/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "name": {
    "ar": "مسبح",
    "en": "Pool",
    "fr": "Piscine"
  },
  "visible": true
}
```

**Answer:** `200`. What was saved.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

### Delete an amenity

`DELETE /api/amenities/:id`

**Who can call it:** Staff with `listings:edit`.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
DELETE /api/amenities/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `message`.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

## Photos

### Upload a photo

`POST /api/images`

**Who can call it:** Staff with `content:edit`.

Then send its `imageId` in an apartment, a car or the app's content.

**Photos in the form**

- `image` (required): Up to 10 MB

**Example**

```http
POST /api/images
Authorization: Bearer ACCESS_TOKEN
Content-Type: multipart/form-data
```

**Answer:** `201`. `imageId` and `url`.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `413`: The photo is larger than 10 MB

### A photo

`GET /api/images/:id`

**Who can call it:** Anyone, without signing in.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
GET /api/images/65f1c0ffee0000000000a001
```

**Answer:** `200`. The photo itself, as WebP.

**Errors**

- `404`: Not found

## Cars

Each car is one real car, so it can have one rental at a time. Times are on a clock in Cairo.

### Cars for the app

`GET /api/cars`

**Who can call it:** Anyone, without signing in.

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `typeId` | id |  |  |
| `service` | `with_driver`, `self_drive` |  |  |
| `pickUp` | text |  | With `dropOff`: only cars that are free |
| `dropOff` | text |  | A time on a clock in Cairo, such as 2026-12-24T10:00 |

**Example**

```http
GET /api/cars?service=with_driver&pickUp=2026-12-24T10:00&dropOff=2026-12-27T10:00
X-Locale: ar
```

**Answer:** `200`. A list of cars.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`

### One car

`GET /api/cars/:id`

**Who can call it:** Anyone, without signing in.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
GET /api/cars/65f1c0ffee0000000000a001
X-Locale: ar
```

**Answer:** `200`. The car, without its plate.

**Errors**

- `404`: Not found

### Periods when the car is taken

`GET /api/cars/:id/availability`

**Who can call it:** Anyone, without signing in.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
GET /api/cars/65f1c0ffee0000000000a001/availability
```

**Answer:** `200`. `busy`, a list of periods.

**Errors**

- `404`: Not found

### Price a rental

`GET /api/cars/:id/quote`

**Who can call it:** Anyone, without signing in.

**In the path**

- `id`: The `_id` of the item

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `service` | `with_driver`, `self_drive` | yes |  |
| `pickUp` | text | yes | A time on a clock in Cairo, such as 2026-12-24T10:00 |
| `dropOff` | text | yes | A time on a clock in Cairo, such as 2026-12-24T10:00 |
| `airport` | `true`, `false` |  | `true` when the car is delivered to or left at the airport. `false` when left out |

**Example**

```http
GET /api/cars/65f1c0ffee0000000000a001/quote?service=with_driver&pickUp=2026-12-24T10:00&dropOff=2026-12-27T10:00&airport=true
```

**Answer:** `200`. `days`, `dayPrice`, `subtotal`, `airportFee` and `total`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `404`: Not found
- `409`: The car isn't free at this time

### The fleet

`GET /api/cars/manage`

**Who can call it:** Staff with `listings:edit` or `bookings:manage`.

**Example**

```http
GET /api/cars/manage
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. Every car in every language, with `withGuestNow` and `bookingsThisMonth`.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Add a car

`POST /api/cars`

**Who can call it:** Staff with `listings:edit`.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `name` | text in each language, as in `{ "ar", "en", "fr" }` | yes | 1 to 100 characters |
| `typeId` | id | yes | From `GET /api/car-types/manage` |
| `modelYear` | whole number | yes | 1950 to 2100 |
| `seats` | whole number | yes | 1 to 60 |
| `gearbox` | `automatic`, `manual` |  |  |
| `airConditioning` | `true` or `false` |  |  |
| `description` | text in each language, as in `{ "ar", "en", "fr" }` |  | 0 to 200 characters |
| `color` | text in each language, as in `{ "ar", "en", "fr" }` |  | 0 to 50 characters |
| `plate` | text |  | Guests see it shortly before pick-up. Up to 20 characters |
| `priceWithDriver` | whole number or null |  | Whole EGP per day. Without a price, the service isn't offered |
| `priceSelfDrive` | whole number or null |  | Whole EGP per day. Without a price, the service isn't offered |
| `includes` | list of text in each language, as in `{ "ar", "en", "fr" }` |  | What the price includes. 1 to 200 characters |
| `photoIds` | list of id |  | Upload each with `POST /api/images` first. Up to 30 items |
| `visible` | `true` or `false` |  |  |
| `sortOrder` | whole number |  | At least 0 |

**Example**

```http
POST /api/cars
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "name": {
    "ar": "مرسيدس S-Class",
    "en": "Mercedes S-Class"
  },
  "typeId": "65f1c0ffee0000000000a001",
  "modelYear": 2025,
  "seats": 4,
  "description": {
    "ar": "سيدان فاخرة",
    "en": "Luxury sedan"
  },
  "plate": "ABC 1234",
  "priceWithDriver": 9000,
  "includes": [
    {
      "ar": "التأمين",
      "en": "Insurance",
      "fr": "Assurance"
    }
  ],
  "photoIds": [
    "65f1c0ffee0000000000a001"
  ]
}
```

**Answer:** `201`. The car.

**Errors**

- `400`: A field, or the type or a photo, isn't valid
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Change a car

`PUT /api/cars/:id`

**Who can call it:** Staff with `listings:edit`.

Send only the fields that change. Texts and lists are replaced as a whole.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `name` | text in each language, as in `{ "ar", "en", "fr" }` |  | 1 to 100 characters |
| `typeId` | id |  |  |
| `modelYear` | whole number |  | 1950 to 2100 |
| `seats` | whole number |  | 1 to 60 |
| `gearbox` | `automatic`, `manual` |  |  |
| `airConditioning` | `true` or `false` |  |  |
| `description` | text in each language, as in `{ "ar", "en", "fr" }` |  | 0 to 200 characters |
| `color` | text in each language, as in `{ "ar", "en", "fr" }` |  | 0 to 50 characters |
| `plate` | text |  | Up to 20 characters |
| `priceWithDriver` | whole number or null |  |  |
| `priceSelfDrive` | whole number or null |  |  |
| `includes` | list of text in each language, as in `{ "ar", "en", "fr" }` |  | 1 to 200 characters |
| `photoIds` | list of id |  | Up to 30 items |
| `visible` | `true` or `false` |  |  |
| `sortOrder` | whole number |  | At least 0 |

**Example**

```http
PUT /api/cars/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "priceSelfDrive": 7000,
  "visible": true
}
```

**Answer:** `200`. The car.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

### Delete a car

`DELETE /api/cars/:id`

**Who can call it:** Staff with `listings:edit`.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
DELETE /api/cars/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `message`.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: It has upcoming bookings. Hide it instead

### Blocked dates of a car

`GET /api/cars/:id/blocks`

**Who can call it:** Staff with `listings:edit` or `bookings:manage`.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
GET /api/cars/65f1c0ffee0000000000a001/blocks
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. A list of current and future blocks.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

### Block dates of a car

`POST /api/cars/:id/blocks`

**Who can call it:** Staff with `listings:edit` or `bookings:manage`.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `from` | text | yes | A day in Cairo, such as 2026-12-24 |
| `to` | text | yes | The first day the car is free again |
| `reason` | `maintenance`, `outside_booking`, `other` | yes |  |
| `note` | text |  | Up to 500 characters |

**Example**

```http
POST /api/cars/65f1c0ffee0000000000a001/blocks
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "from": "2026-12-24",
  "to": "2026-12-26",
  "reason": "maintenance",
  "note": "Yearly service"
}
```

**Answer:** `201`. The block.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: The car is taken in this period

### Free blocked dates of a car

`DELETE /api/cars/:id/blocks/:blockId`

**Who can call it:** Staff with `listings:edit` or `bookings:manage`.

**In the path**

- `id`: The `_id` of the item
- `blockId`: The `_id` of the item

**Example**

```http
DELETE /api/cars/65f1c0ffee0000000000a001/blocks/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `message`.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

## Car types

### Car types for the app

`GET /api/car-types`

**Who can call it:** Anyone, without signing in.

**Example**

```http
GET /api/car-types
X-Locale: ar
```

**Answer:** `200`. A list with each `_id` and `name`, without the hidden ones.

### Car types for the dashboard

`GET /api/car-types/manage`

**Who can call it:** Staff with `listings:edit`.

**Example**

```http
GET /api/car-types/manage
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. A list with every language, and the hidden ones too.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Add a car type

`POST /api/car-types`

**Who can call it:** Staff with `listings:edit`.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `name` | text in each language, as in `{ "ar", "en", "fr" }` | yes | 1 to 100 characters |
| `visible` | `true` or `false` |  |  |
| `sortOrder` | whole number |  | Its place in the list. Last when left out. At least 0 |

**Example**

```http
POST /api/car-types
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "name": {
    "ar": "سيدان",
    "en": "Sedan",
    "fr": "Berline"
  }
}
```

**Answer:** `201`. What was saved.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Change a car type

`PUT /api/car-types/:id`

**Who can call it:** Staff with `listings:edit`.

Send only the fields that change. A text is replaced as a whole, so send all its languages.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `name` | text in each language, as in `{ "ar", "en", "fr" }` |  | 1 to 100 characters |
| `visible` | `true` or `false` |  |  |
| `sortOrder` | whole number |  | At least 0 |

**Example**

```http
PUT /api/car-types/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "name": {
    "ar": "سيدان",
    "en": "Sedan",
    "fr": "Berline"
  },
  "visible": true
}
```

**Answer:** `200`. What was saved.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

### Delete a car type

`DELETE /api/car-types/:id`

**Who can call it:** Staff with `listings:edit`.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
DELETE /api/car-types/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `message`.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: Some cars have it. Move them first, or hide it

## Drivers

### List the drivers

`GET /api/drivers`

**Who can call it:** Staff with `listings:edit` or `bookings:manage`.

**Example**

```http
GET /api/drivers
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. Each driver with `tripsThisMonth` and `status`: `available`, `on_trip` or `inactive`.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Add a driver

`POST /api/drivers`

**Who can call it:** Staff with `listings:edit` or `bookings:manage`.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `name` | text | yes | 2 to 100 characters |
| `phone` | text | yes |  |
| `licenceValidUntil` | text | yes | A day in Cairo, such as 2026-12-24 |
| `rating` | number or null |  |  |
| `active` | `true` or `false` |  |  |

**Example**

```http
POST /api/drivers
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "name": "Karim Mahmoud",
  "phone": "+20 100 000 0000",
  "licenceValidUntil": "2028-05-31",
  "rating": 4.8
}
```

**Answer:** `201`. The driver.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Change a driver

`PUT /api/drivers/:id`

**Who can call it:** Staff with `listings:edit` or `bookings:manage`.

Send only the fields that change.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `name` | text |  | 2 to 100 characters |
| `phone` | text |  |  |
| `licenceValidUntil` | text |  | A day in Cairo, such as 2026-12-24 |
| `rating` | number or null |  |  |
| `active` | `true` or `false` |  |  |

**Example**

```http
PUT /api/drivers/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "active": false
}
```

**Answer:** `200`. The driver.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

### Delete a driver

`DELETE /api/drivers/:id`

**Who can call it:** Staff with `listings:edit` or `bookings:manage`.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
DELETE /api/drivers/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `message`.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: They have trips. Make them inactive instead

## Favorites and reviews

### My saved apartments

`GET /api/favorites`

**Who can call it:** A signed-in guest.

**Example**

```http
GET /api/favorites
Authorization: Bearer ACCESS_TOKEN
X-Locale: ar
```

**Answer:** `200`. A list of apartments.

**Errors**

- `401`: Not signed in, or signed out since

### Save an apartment

`PUT /api/favorites/:apartmentId`

**Who can call it:** A signed-in guest.

**In the path**

- `apartmentId`: The `_id` of the item

**Example**

```http
PUT /api/favorites/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `favorite`: `true`.

**Errors**

- `401`: Not signed in, or signed out since
- `404`: Not found

### Remove a saved apartment

`DELETE /api/favorites/:apartmentId`

**Who can call it:** A signed-in guest.

**In the path**

- `apartmentId`: The `_id` of the item

**Example**

```http
DELETE /api/favorites/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `favorite`: `false`.

**Errors**

- `401`: Not signed in, or signed out since
- `404`: Not found

### Published reviews of an apartment

`GET /api/apartments/:id/reviews`

**Who can call it:** Anyone, without signing in.

**In the path**

- `id`: The `_id` of the item

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `sort` | `newest`, `highest`, `lowest`, `photos` |  | `newest` when left out |
| `page` | whole number |  | At least 1. `1` when left out |

**Example**

```http
GET /api/apartments/65f1c0ffee0000000000a001/reviews?sort=newest&page=1
```

**Answer:** `200`. The averages, `page`, `pages` and `reviews`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `404`: Not found

### Reviews for the dashboard

`GET /api/reviews/manage`

**Who can call it:** Staff with `content:edit`.

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `tab` | `pending`, `published`, `hidden` |  | `pending` when left out |
| `page` | whole number |  | At least 1. `1` when left out |

**Example**

```http
GET /api/reviews/manage?tab=pending&page=1
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `pending`, `summary`, `topRated`, `total`, `page`, `pages` and `reviews`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Publish, hide or answer a review

`PATCH /api/reviews/manage/:id`

**Who can call it:** Staff with `content:edit`.

Send only the fields that change.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `status` | `published`, `hidden` |  |  |
| `reply` | text |  | Up to 1000 characters |

**Example**

```http
PATCH /api/reviews/manage/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "status": "published",
  "reply": "Thank you for your stay"
}
```

**Answer:** `200`. The review.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

## My bookings

For the app. Dates are days in Cairo, and the check-out day is not a booked night. A new booking holds its nights until `payUntil`.

### Book an apartment

`POST /api/bookings`

**Who can call it:** A signed-in guest.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `apartmentId` | id | yes |  |
| `checkIn` | text | yes | A day in Cairo, such as 2026-12-24 |
| `checkOut` | text | yes | A day in Cairo, such as 2026-12-24 |
| `adults` | whole number | yes | 1 to 50 |
| `children` | whole number |  | 0 to 50. `0` when left out |

**Example**

```http
POST /api/bookings
Authorization: Bearer ACCESS_TOKEN
X-Locale: ar
Content-Type: application/json

{
  "apartmentId": "65f1c0ffee0000000000a001",
  "checkIn": "2026-12-24",
  "checkOut": "2026-12-27",
  "adults": 2,
  "children": 1
}
```

**Answer:** `201`. The booking, with `status` `awaiting_payment` and `payUntil`.

**Errors**

- `400`: The dates or guests break a rule. `message` says which
- `401`: Not signed in, or signed out since
- `409`: A night is taken, the profile isn't complete, or the guest has 3 unpaid bookings
- `503`: Bookings are paused for maintenance. Show `message`

### List my bookings

`GET /api/bookings`

**Who can call it:** A signed-in guest.

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `tab` | `upcoming`, `past`, `cancelled` |  | `upcoming` when left out |

**Example**

```http
GET /api/bookings?tab=upcoming
Authorization: Bearer ACCESS_TOKEN
X-Locale: ar
```

**Answer:** `200`. A list of bookings.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since

### One of my bookings

`GET /api/bookings/:id`

**Who can call it:** A signed-in guest.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
GET /api/bookings/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
X-Locale: ar
```

**Answer:** `200`. The booking with its price, refunds, address once confirmed, `guideAvailableAt`, `idRequired` and `canReview`.

**Errors**

- `401`: Not signed in, or signed out since
- `404`: Not found

### Check-in guide

`GET /api/bookings/:id/guide`

**Who can call it:** A signed-in guest.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
GET /api/bookings/65f1c0ffee0000000000a001/guide
Authorization: Bearer ACCESS_TOKEN
X-Locale: ar
```

**Answer:** `200`. `doorCode`, `validFrom`, `validUntil`, `address`, position, Wi-Fi and times.

**Errors**

- `401`: Not signed in, or signed out since
- `404`: Not found
- `409`: Not open yet (`availableAt`), or it waits for the guest's ID (`idRequired`)
- `410`: The stay has ended

### What cancelling now would cost

`GET /api/bookings/:id/cancellation`

**Who can call it:** A signed-in guest.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
GET /api/bookings/65f1c0ffee0000000000a001/cancellation
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `free`, `freeUntil`, `amountPaid`, `cancellationFee` and `refundAmount`.

**Errors**

- `401`: Not signed in, or signed out since
- `404`: Not found
- `409`: It can't be cancelled any more

### Cancel my booking

`POST /api/bookings/:id/cancel`

**Who can call it:** A signed-in guest.

An unpaid booking is cancelled at once. For a paid one, the answer is `202` when staff have to approve it first.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `reason` | text |  | Up to 500 characters |

**Example**

```http
POST /api/bookings/65f1c0ffee0000000000a001/cancel
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "reason": "Change of plans"
}
```

**Answer:** `200`. `cancelled` and `booking`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `404`: Not found
- `409`: It can't be cancelled any more, or it was already asked

### Price new dates

`POST /api/bookings/:id/changes/preview`

**Who can call it:** A signed-in guest.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `type` | `extend`, `dates` | yes |  |
| `checkOut` | text | yes | A day in Cairo, such as 2026-12-24 |
| `checkIn` | text |  | A day in Cairo, such as 2026-12-24 |

**Example**

```http
POST /api/bookings/65f1c0ffee0000000000a001/changes/preview
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "type": "extend",
  "checkOut": "2026-12-29"
}
```

**Answer:** `200`. The new `total`, the `currentTotal` and the `difference`.

**Errors**

- `400`: The dates or guests break a rule. `message` says which
- `401`: Not signed in, or signed out since
- `404`: Not found
- `409`: A night is taken, or it's too late to change

### Ask for new dates

`POST /api/bookings/:id/changes`

**Who can call it:** A signed-in guest.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `type` | `extend`, `dates` | yes |  |
| `checkOut` | text | yes | A day in Cairo, such as 2026-12-24 |
| `checkIn` | text |  | A day in Cairo, such as 2026-12-24 |

**Example**

```http
POST /api/bookings/65f1c0ffee0000000000a001/changes
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "type": "dates",
  "checkIn": "2026-12-25",
  "checkOut": "2026-12-28"
}
```

**Answer:** `201`. The request. The booking shows it as `openChange`.

**Errors**

- `400`: The dates or guests break a rule. `message` says which
- `401`: Not signed in, or signed out since
- `404`: Not found
- `409`: A night is taken, it's too late, or another request is open
- `503`: Bookings are paused for maintenance. Show `message`

### Change the number of guests

`PATCH /api/bookings/:id/guests`

**Who can call it:** A signed-in guest.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `adults` | whole number | yes | 1 to 50 |
| `children` | whole number |  | 0 to 50. `0` when left out |

**Example**

```http
PATCH /api/bookings/65f1c0ffee0000000000a001/guests
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "adults": 2,
  "children": 0
}
```

**Answer:** `200`. The booking.

**Errors**

- `400`: Too many guests for this apartment
- `401`: Not signed in, or signed out since
- `404`: Not found

### Review my stay

`POST /api/bookings/:id/review`

**Who can call it:** A signed-in guest.

Send JSON, or a form when there are photos.

**In the path**

- `id`: The `_id` of the item

**Form fields**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `rating` | whole number | yes | 1 to 5. 1 to 5 |
| `liked` | list of `cleanliness`, `location`, `quietness`, `communication`, `appliances` |  | Any of `cleanliness`, `location`, `quietness`, `communication` and `appliances`. In a form, put commas between them. Up to 5 items |
| `text` | text |  | Up to 2000 characters |

**Photos in the form**

- `photos`: Up to 5 photos, 10 MB each

**Example**

```http
POST /api/bookings/65f1c0ffee0000000000a001/review
Authorization: Bearer ACCESS_TOKEN
Content-Type: multipart/form-data
```

**Answer:** `201`. `message` and `status`: `published` or `pending`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `404`: Not found
- `409`: Before check-out, or already reviewed

## Bookings in the dashboard

### List and search bookings

`GET /api/bookings/manage`

**Who can call it:** Staff with `bookings:manage` or `refunds:approve`.

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `tab` | `all`, `awaiting_payment`, `confirmed`, `staying`, `completed`, `cancelled` |  | `all` when left out |
| `apartmentId` | id |  |  |
| `paymentMethod` | `card`, `wallet`, `cash`, `bank_transfer`, `instapay` |  |  |
| `from` | text |  | With `to`: bookings with a night in this period |
| `to` | text |  | A day in Cairo, such as 2026-12-24 |
| `q` | text |  | Text to search for. Up to 100 characters |
| `page` | whole number |  | At least 1. `1` when left out |

**Example**

```http
GET /api/bookings/manage?tab=confirmed&q=RR-10001&page=1
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `total`, `page`, `pages` and `bookings`. `idStatus` is `not_uploaded`, `pending`, `accepted` or `declined`, and `null` when the guest has no account.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Add a booking from a phone call

`POST /api/bookings/manage`

**Who can call it:** Staff with `bookings:manage`.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `apartmentId` | id | yes |  |
| `guestName` | text | yes | 2 to 100 characters |
| `guestPhone` | text | yes | 5 to 30 characters |
| `guestEmail` | `` or email |  |  |
| `checkIn` | text | yes | A day in Cairo, such as 2026-12-24 |
| `checkOut` | text | yes | A day in Cairo, such as 2026-12-24 |
| `adults` | whole number |  | 1 to 50. `1` when left out |
| `children` | whole number |  | 0 to 50. `0` when left out |
| `paidWith` | `card`, `wallet`, `cash`, `bank_transfer`, `instapay` |  | Set it when the guest has already paid in full |

**Example**

```http
POST /api/bookings/manage
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "apartmentId": "65f1c0ffee0000000000a001",
  "guestName": "Ahmed Hussein",
  "guestPhone": "+20 100 000 0000",
  "guestEmail": "guest@example.com",
  "checkIn": "2026-12-24",
  "checkOut": "2026-12-27",
  "adults": 2,
  "paidWith": "cash"
}
```

**Answer:** `201`. The booking.

**Errors**

- `400`: The dates or guests break a rule. `message` says which
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `409`: A night is taken

### One booking

`GET /api/bookings/manage/:id`

**Who can call it:** Staff with `bookings:manage` or `refunds:approve`.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
GET /api/bookings/manage/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. The booking with the guest, door code, `activity` and what a `cancellation` would cost.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

### Record a payment

`POST /api/bookings/manage/:id/confirm-payment`

**Who can call it:** Staff with `bookings:manage`.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `method` | `card`, `wallet`, `cash`, `bank_transfer`, `instapay` | yes |  |

**Example**

```http
POST /api/bookings/manage/65f1c0ffee0000000000a001/confirm-payment
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "method": "instapay"
}
```

**Answer:** `200`. The booking, now `confirmed`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: Already paid, or cancelled

### Cancel a booking

`POST /api/bookings/manage/:id/cancel`

**Who can call it:** Staff with `bookings:manage` or `refunds:approve`.

A paid booking needs `refunds:approve`.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `reason` | text |  | Up to 500 characters |
| `fee` | whole number |  | Whole EGP to keep. Left out, the cancellation policy decides. At least 0 |

**Example**

```http
POST /api/bookings/manage/65f1c0ffee0000000000a001/cancel
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "reason": "The guest asked by phone",
  "fee": 0
}
```

**Answer:** `200`. The booking.

**Errors**

- `400`: The fee is more than the guest paid
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: It can't be cancelled

### Change the dates

`POST /api/bookings/manage/:id/changes`

**Who can call it:** Staff with `bookings:manage`.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `type` | `extend`, `dates` | yes |  |
| `checkOut` | text | yes | A day in Cairo, such as 2026-12-24 |
| `checkIn` | text |  | A day in Cairo, such as 2026-12-24 |

**Example**

```http
POST /api/bookings/manage/65f1c0ffee0000000000a001/changes
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "type": "extend",
  "checkOut": "2026-12-29"
}
```

**Answer:** `201`. The request: `applied`, or `awaiting_payment` when a difference has to be paid.

**Errors**

- `400`: The dates or guests break a rule. `message` says which
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: A night is taken

### Open the check-in guide now

`POST /api/bookings/manage/:id/send-guide`

**Who can call it:** Staff with `bookings:manage`.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
POST /api/bookings/manage/65f1c0ffee0000000000a001/send-guide
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. The booking.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: The booking isn't confirmed

### Create or set a door code

`PUT /api/bookings/manage/:id/door-code`

**Who can call it:** Staff with `doorCodes:create`.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `code` | text |  | 4 to 8 digits. Left out, the server creates one |

**Example**

```http
PUT /api/bookings/manage/65f1c0ffee0000000000a001/door-code
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "code": "4719"
}
```

**Answer:** `200`. The booking.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: The booking isn't confirmed

### Requests to extend, change dates or cancel

`GET /api/bookings/manage/changes`

**Who can call it:** Staff with `bookings:manage` or `refunds:approve`.

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `tab` | `pending`, `approved`, `declined` |  | `pending` when left out |
| `page` | whole number |  | At least 1. `1` when left out |

**Example**

```http
GET /api/bookings/manage/changes?tab=pending&page=1
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `pending`, `total`, `page`, `pages` and `requests`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Approve a request

`POST /api/bookings/manage/changes/:id/approve`

**Who can call it:** Staff with `bookings:manage` or `refunds:approve`.

Cancellations need `refunds:approve`, and date changes `bookings:manage`.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
POST /api/bookings/manage/changes/65f1c0ffee0000000000a001/approve
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. The request.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: Already decided

### Decline a request

`POST /api/bookings/manage/changes/:id/decline`

**Who can call it:** Staff with `bookings:manage` or `refunds:approve`.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `reason` | text | yes | The guest reads it. 1 to 500 characters |

**Example**

```http
POST /api/bookings/manage/changes/65f1c0ffee0000000000a001/decline
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "reason": "The apartment is booked on these days"
}
```

**Answer:** `200`. The request.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: Already decided

### Record the payment of a difference

`POST /api/bookings/manage/changes/:id/confirm-payment`

**Who can call it:** Staff with `bookings:manage`.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `method` | `card`, `wallet`, `cash`, `bank_transfer`, `instapay` | yes |  |

**Example**

```http
POST /api/bookings/manage/changes/65f1c0ffee0000000000a001/confirm-payment
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "method": "cash"
}
```

**Answer:** `200`. The booking with its new dates.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: The request isn't waiting for payment

## Calendar

### Bookings and blocked dates of every apartment

`GET /api/calendar`

**Who can call it:** Staff with `bookings:manage`.

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `from` | text | yes | A day in Cairo, such as 2026-12-24 |
| `to` | text | yes | Up to 100 days after `from` |

**Example**

```http
GET /api/calendar?from=2026-12-01&to=2027-01-01
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. Each apartment with its entries.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Block dates

`POST /api/calendar/blocks`

**Who can call it:** Staff with `bookings:manage`.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `apartmentId` | id | yes |  |
| `from` | text | yes | A day in Cairo, such as 2026-12-24 |
| `to` | text | yes | The first day the apartment is free again |
| `reason` | `maintenance`, `website_booking`, `owner_stay`, `other` | yes | `website_booking` for a booking made on the website |
| `note` | text |  | Up to 500 characters |

**Example**

```http
POST /api/calendar/blocks
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "apartmentId": "65f1c0ffee0000000000a001",
  "from": "2026-12-24",
  "to": "2026-12-27",
  "reason": "website_booking",
  "note": "Booking 1042"
}
```

**Answer:** `201`. The block.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `409`: A night is taken

### Free blocked dates

`DELETE /api/calendar/blocks/:id`

**Who can call it:** Staff with `bookings:manage`.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
DELETE /api/calendar/blocks/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `message`.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

## Booking rules

### Read the rules

`GET /api/booking-rules`

**Who can call it:** Anyone, without signing in.

**Example**

```http
GET /api/booking-rules
```

**Answer:** `200`. Every rule with its value.

### Change the rules

`PUT /api/booking-rules`

**Who can call it:** Staff with `settings:manage`.

Send only the rules that change.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `checkInTime` | text |  | A time of day in Cairo, such as 14:00 |
| `checkOutTime` | text |  | A time of day in Cairo, such as 14:00 |
| `earlyCheckIn` | `on_request`, `not_available` |  |  |
| `lateCheckOut` | `on_request`, `not_available` |  |  |
| `guideHoursBefore` | whole number |  | 0 to 168 |
| `minStay` | whole number |  | 1 to 365 |
| `maxStay` | whole number |  | 1 to 365 |
| `maxDaysAhead` | whole number |  | 1 to 730 |
| `paymentMinutes` | whole number |  | How long an unpaid booking holds its nights. 5 to 10080 |
| `serviceFee` | whole number |  | Whole EGP for each booking. 0 to 1000000 |
| `freeCancelHours` | whole number |  | 0 to 720 |
| `lateCancelNights` | whole number |  | 0 to 365 |
| `autoRefund` | `true` or `false` |  | When off, cancelling a paid booking waits for approval |
| `refundDaysFrom` | whole number |  | 0 to 60 |
| `refundDaysTo` | whole number |  | 1 to 60 |
| `changeHours` | whole number |  | 0 to 720 |
| `extendUntilTime` | text |  | A time of day in Cairo, such as 14:00 |
| `autoApproveExtensions` | `true` or `false` |  |  |
| `requireId` | `true` or `false` |  | The check-in guide waits for an accepted ID |
| `idReviewHours` | whole number |  | 1 to 72 |
| `supportFrom` | text |  | The same as `supportTo` means all day |
| `supportTo` | text |  | A time of day in Cairo, such as 14:00 |
| `autoPublishReviews` | `true` or `false` |  | Reviews of 4 stars and up need no approval |
| `arrivalReminderHours` | list of whole number |  | Hours before arrival. An empty list sends none. Up to 5 items |
| `checkoutReminderTime` | text |  | A time of day in Cairo, such as 14:00 |
| `reviewRequestDays` | whole number |  | 0 to 30 |
| `carMinDays` | whole number |  | 1 to 365 |
| `carHoursFrom` | text |  | A time of day in Cairo, such as 14:00 |
| `carHoursTo` | text |  | `00:00` is midnight |
| `airportFee` | whole number |  | Whole EGP. 0 to 1000000 |
| `driverDetailsHours` | whole number |  | 0 to 168 |
| `carFreeCancelHours` | whole number |  | 0 to 720 |
| `carLateCancelDays` | whole number |  | 0 to 365 |

**Example**

```http
PUT /api/booking-rules
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "checkInTime": "15:00",
  "freeCancelHours": 24
}
```

**Answer:** `200`. Every rule with its value.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Who changed which rule

`GET /api/booking-rules/changes`

**Who can call it:** Staff with `settings:manage`.

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `page` | whole number |  | At least 1. `1` when left out |

**Example**

```http
GET /api/booking-rules/changes?page=1
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `total`, `page`, `pages` and `changes`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Apartments with their own times or minimum stay

`GET /api/booking-rules/exceptions`

**Who can call it:** Staff with `settings:manage`.

**Example**

```http
GET /api/booking-rules/exceptions
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. A list with each `title` and its own `rules`.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

## My car bookings

### Book a car

`POST /api/car-bookings`

**Who can call it:** A signed-in guest.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `carId` | id | yes |  |
| `service` | `with_driver`, `self_drive` | yes |  |
| `pickUp` | text | yes | A time on a clock in Cairo, such as 2026-12-24T10:00 |
| `dropOff` | text | yes | A time on a clock in Cairo, such as 2026-12-24T10:00 |
| `from` | object | yes | `apartment` uses the linked apartment booking. `airport` and `address` need `text` |
| `from.type` | `apartment`, `airport`, `address` | yes |  |
| `from.text` | text |  | 1 to 300 characters |
| `to` | object | yes | The same as `from`. An airport on either side adds the airport fee once |
| `to.type` | `apartment`, `airport`, `address` | yes |  |
| `to.text` | text |  | 1 to 300 characters |
| `apartmentBookingId` | id |  | A confirmed apartment booking. Needed for an `apartment` place |
| `hasLicence` | `true` or `false` |  | Must be `true` for `self_drive`. `false` when left out |

**Example**

```http
POST /api/car-bookings
Authorization: Bearer ACCESS_TOKEN
X-Locale: ar
Content-Type: application/json

{
  "carId": "65f1c0ffee0000000000a001",
  "service": "with_driver",
  "pickUp": "2026-12-24T10:00",
  "dropOff": "2026-12-27T10:00",
  "from": {
    "type": "apartment"
  },
  "to": {
    "type": "airport",
    "text": "Cairo International Airport, Terminal 3"
  },
  "apartmentBookingId": "65f1c0ffee0000000000a001"
}
```

**Answer:** `201`. The booking, with `status` `awaiting_payment` and `payUntil`.

**Errors**

- `400`: A time, a place or the licence isn't valid. `message` says which
- `401`: Not signed in, or signed out since
- `409`: The car is taken, the profile isn't complete, or the guest has too many unpaid bookings
- `503`: Bookings are paused for maintenance. Show `message`

### List my car bookings

`GET /api/car-bookings`

**Who can call it:** A signed-in guest.

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `tab` | `upcoming`, `past`, `cancelled` |  | `upcoming` when left out |

**Example**

```http
GET /api/car-bookings?tab=upcoming
Authorization: Bearer ACCESS_TOKEN
X-Locale: ar
```

**Answer:** `200`. A list of bookings.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since

### One of my car bookings

`GET /api/car-bookings/:id`

**Who can call it:** A signed-in guest.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
GET /api/car-bookings/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
X-Locale: ar
```

**Answer:** `200`. The booking. `driver` and `plate` are `null` until `detailsAvailableAt`.

**Errors**

- `401`: Not signed in, or signed out since
- `404`: Not found

### What cancelling now would cost

`GET /api/car-bookings/:id/cancellation`

**Who can call it:** A signed-in guest.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
GET /api/car-bookings/65f1c0ffee0000000000a001/cancellation
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `free`, `freeUntil`, `amountPaid`, `cancellationFee` and `refundAmount`.

**Errors**

- `401`: Not signed in, or signed out since
- `404`: Not found
- `409`: It can't be cancelled any more

### Cancel my car booking

`POST /api/car-bookings/:id/cancel`

**Who can call it:** A signed-in guest.

An unpaid booking is cancelled at once. For a paid one, the answer is `202` when staff have to approve it first.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `reason` | text |  | Up to 500 characters |

**Example**

```http
POST /api/car-bookings/65f1c0ffee0000000000a001/cancel
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "reason": "Change of plans"
}
```

**Answer:** `200`. `cancelled` and `booking`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `404`: Not found
- `409`: It can't be cancelled any more, or it was already asked

## Car bookings in the dashboard

### List and search car bookings

`GET /api/car-bookings/manage`

**Who can call it:** Staff with `bookings:manage` or `refunds:approve`.

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `tab` | `all`, `awaiting_payment`, `needs_driver`, `confirmed`, `in_progress`, `completed`, `cancel_requested`, `cancelled` |  | `all` when left out |
| `q` | text |  | Text to search for. Up to 100 characters |
| `page` | whole number |  | At least 1. `1` when left out |

**Example**

```http
GET /api/car-bookings/manage?tab=needs_driver&page=1
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `needingDriver`, `cancelRequests`, `total`, `page`, `pages` and `bookings`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Add a car booking from a phone call

`POST /api/car-bookings/manage`

**Who can call it:** Staff with `bookings:manage`.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `carId` | id | yes |  |
| `service` | `with_driver`, `self_drive` | yes |  |
| `pickUp` | text | yes | A time on a clock in Cairo, such as 2026-12-24T10:00 |
| `dropOff` | text | yes | A time on a clock in Cairo, such as 2026-12-24T10:00 |
| `from` | object | yes | `apartment` uses the linked apartment booking. `airport` and `address` need `text` |
| `from.type` | `apartment`, `airport`, `address` | yes |  |
| `from.text` | text |  | 1 to 300 characters |
| `to` | object | yes | The same as `from`. An airport on either side adds the airport fee once |
| `to.type` | `apartment`, `airport`, `address` | yes |  |
| `to.text` | text |  | 1 to 300 characters |
| `apartmentBookingId` | id |  | A confirmed apartment booking. Needed for an `apartment` place |
| `guestName` | text | yes | 2 to 100 characters |
| `guestPhone` | text | yes | 5 to 30 characters |
| `guestEmail` | `` or email |  |  |
| `paidWith` | `card`, `wallet`, `cash`, `bank_transfer`, `instapay` |  | Set it when the guest has already paid in full |

**Example**

```http
POST /api/car-bookings/manage
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "carId": "65f1c0ffee0000000000a001",
  "service": "with_driver",
  "pickUp": "2026-12-24T10:00",
  "dropOff": "2026-12-27T10:00",
  "from": {
    "type": "apartment"
  },
  "to": {
    "type": "airport",
    "text": "Cairo International Airport, Terminal 3"
  },
  "apartmentBookingId": "65f1c0ffee0000000000a001",
  "guestName": "Ahmed Hussein",
  "guestPhone": "+20 100 000 0000",
  "paidWith": "cash"
}
```

**Answer:** `201`. The booking.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `409`: The car is taken

### One car booking

`GET /api/car-bookings/manage/:id`

**Who can call it:** Staff with `bookings:manage` or `refunds:approve`.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
GET /api/car-bookings/manage/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. The booking, and what a `cancellation` would cost.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

### Record a payment

`POST /api/car-bookings/manage/:id/confirm-payment`

**Who can call it:** Staff with `bookings:manage`.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `method` | `card`, `wallet`, `cash`, `bank_transfer`, `instapay` | yes |  |

**Example**

```http
POST /api/car-bookings/manage/65f1c0ffee0000000000a001/confirm-payment
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "method": "cash"
}
```

**Answer:** `200`. The booking, now `confirmed`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: Already paid, or cancelled

### Drivers for this trip

`GET /api/car-bookings/manage/:id/drivers`

**Who can call it:** Staff with `bookings:manage`.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
GET /api/car-bookings/manage/65f1c0ffee0000000000a001/drivers
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. Each driver with `status`: `available`, `busy`, `licence_expires` or `assigned`.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

### Assign a driver

`PUT /api/car-bookings/manage/:id/driver`

**Who can call it:** Staff with `bookings:manage`.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `driverId` | id | yes |  |
| `plate` | text |  | Left out, the car's own plate stays. 1 to 20 characters |
| `sendDetailsAutomatically` | `true` or `false` |  | Shows the driver to the guest some hours before pick-up. `true` when left out |

**Example**

```http
PUT /api/car-bookings/manage/65f1c0ffee0000000000a001/driver
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "driverId": "65f1c0ffee0000000000a001",
  "plate": "ABC 1234"
}
```

**Answer:** `200`. The booking.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: The driver is busy, inactive or has an old licence

### Show the driver to the guest now

`POST /api/car-bookings/manage/:id/send-driver`

**Who can call it:** Staff with `bookings:manage`.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
POST /api/car-bookings/manage/65f1c0ffee0000000000a001/send-driver
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. The booking.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: There is no driver, or the booking isn't confirmed

### Cancel, or approve a guest's request

`POST /api/car-bookings/manage/:id/cancel`

**Who can call it:** Staff with `bookings:manage` or `refunds:approve`.

A paid booking needs `refunds:approve`.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `reason` | text |  | Up to 500 characters |
| `fee` | whole number |  | Whole EGP to keep. Left out, the cancellation policy decides. At least 0 |

**Example**

```http
POST /api/car-bookings/manage/65f1c0ffee0000000000a001/cancel
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "reason": "The guest asked by phone"
}
```

**Answer:** `200`. The booking.

**Errors**

- `400`: The fee is more than the guest paid
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: It can't be cancelled

### Decline a request to cancel

`POST /api/car-bookings/manage/:id/decline-cancellation`

**Who can call it:** Staff with `bookings:manage` or `refunds:approve`.

A paid booking needs `refunds:approve`.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `reason` | text | yes | The guest reads it. 1 to 500 characters |

**Example**

```http
POST /api/car-bookings/manage/65f1c0ffee0000000000a001/decline-cancellation
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "reason": "Pick-up is in one hour"
}
```

**Answer:** `200`. The booking.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: There is no open request

## Server

### Check that the server works

`GET /api/health`

**Who can call it:** Anyone, without signing in.

**Example**

```http
GET /api/health
```

**Answer:** `200`. `database`: `connected`.

**Errors**

- `503`: The server can't reach its database

## Languages

The app starts with Arabic and English. Turn on more in `languages` with `PUT /api/content/manage/settings`, then add their texts next to `ar` and `en` wherever staff write a text. A text without a translation shows in English.

### Languages the app offers

`GET /api/languages`

**Who can call it:** Anyone, without signing in.

**Example**

```http
GET /api/languages
```

**Answer:** `200`. A list with each `code`, `name` in its own language, `englishName` and `direction`: `ltr` or `rtl`.

## App content

### Everything the app needs when it opens

`GET /api/content`

**Who can call it:** Anyone, without signing in.

**Example**

```http
GET /api/content
X-Locale: ar
```

**Answer:** `200`. `home`, `welcome`, `emptyScreens`, `search`, `houseRules`, `faq`, `policies`, `identity`, `settings` and `whatsappMessage`.

### Every word of the app

`GET /api/content/texts`

**Who can call it:** Anyone, without signing in.

**Example**

```http
GET /api/content/texts
X-Locale: ar
```

**Answer:** `200`. An object with each key and its text.

### One page for the dashboard

`GET /api/content/manage/:key`

**Who can call it:** Staff with `content:edit` or `settings:manage`.

**In the path**

- `key`: One of `home`, `welcome`, `emptyScreens`, `search`, `houseRules`, `faq`, `policies`, `identity`, `settings`, `messaging`

**Example**

```http
GET /api/content/manage/{key}
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `content`, `published`, `hasDraft`, and who saved and published it.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

### Save the home screen

`PUT /api/content/manage/home`

**Who can call it:** Staff with `content:edit`.

Send the whole page. It is saved as a draft until you publish it.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `[].key` | `upcoming_stay`, `quick_search`, `areas_bar`, `cars_banner`, `top_picks`, `near_you` | yes |  |
| `[].visible` | `true` or `false` | yes |  |
| `[].title` | text in each language, as in `{ "ar", "en", "fr" }` | yes | 0 to 80 characters |
| `[].description` | text in each language, as in `{ "ar", "en", "fr" }` | yes | 0 to 200 characters |
| `[].opens` | `cars`, `search`, `favorites`, `none` | yes |  |
| `[].showFrom` | date and time or null | yes |  |
| `[].showUntil` | date and time or null | yes |  |

**Example**

```http
PUT /api/content/manage/home
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

[
  {
    "key": "upcoming_stay",
    "visible": true,
    "title": {
      "ar": "",
      "en": ""
    },
    "description": {
      "ar": "",
      "en": ""
    },
    "opens": "none",
    "showFrom": null,
    "showUntil": null
  },
  {
    "key": "quick_search",
    "visible": true,
    "title": {
      "ar": "",
      "en": ""
    },
    "description": {
      "ar": "",
      "en": ""
    },
    "opens": "none",
    "showFrom": null,
    "showUntil": null
  },
  {
    "key": "areas_bar",
    "visible": true,
    "title": {
      "ar": "",
      "en": ""
    },
    "description": {
      "ar": "",
      "en": ""
    },
    "opens": "none",
    "showFrom": null,
    "showUntil": null
  },
  {
    "key": "cars_banner",
    "visible": true,
    "title": {
      "ar": "سيارات فاخرة بسائق",
      "en": "Luxury cars with driver"
    },
    "description": {
      "ar": "من المطار إلى باب الشقة، بحجز واحد",
      "en": "From the airport to your door, in one booking"
    },
    "opens": "cars",
    "showFrom": null,
    "showUntil": null
  },
  {
    "key": "top_picks",
    "visible": true,
    "title": {
      "ar": "شقق مختارة",
      "en": "Featured stays"
    },
    "description": {
      "ar": "",
      "en": ""
    },
    "opens": "none",
    "showFrom": null,
    "showUntil": null
  },
  {
    "key": "near_you",
    "visible": true,
    "title": {
      "ar": "بالقرب منك",
      "en": "Near you"
    },
    "description": {
      "ar": "",
      "en": ""
    },
    "opens": "none",
    "showFrom": null,
    "showUntil": null
  }
]
```

**Answer:** `200`. `content`, `published`, `hasDraft`, and who saved and published it.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Save the welcome screens

`PUT /api/content/manage/welcome`

**Who can call it:** Staff with `content:edit`.

Send the whole page. It is saved as a draft until you publish it.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `[].visible` | `true` or `false` | yes |  |
| `[].title` | text in each language, as in `{ "ar", "en", "fr" }` | yes | 1 to 80 characters |
| `[].description` | text in each language, as in `{ "ar", "en", "fr" }` | yes | 0 to 300 characters |
| `[].imageId` | id or null | yes |  |

**Example**

```http
PUT /api/content/manage/welcome
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

[
  {
    "visible": true,
    "title": {
      "ar": "احجز شقتك في دقائق",
      "en": "Book your apartment in minutes"
    },
    "description": {
      "ar": "شقق فندقية مفروشة بالكامل في أفضل مناطق القاهرة والجيزة، بصور وأسعار حقيقية.",
      "en": "Fully furnished serviced apartments in the best areas of Cairo and Giza, with real photos and prices."
    },
    "imageId": null
  },
  {
    "visible": true,
    "title": {
      "ar": "ادفع أونلاين بأمان",
      "en": "Pay online, safely"
    },
    "description": {
      "ar": "ادفع بالبطاقة أو المحفظة الإلكترونية عبر Paymob، ويتأكد حجزك فورًا.",
      "en": "Pay by card or mobile wallet through Paymob and your booking is confirmed right away."
    },
    "imageId": null
  },
  {
    "visible": true,
    "title": {
      "ar": "دليل الوصول على هاتفك",
      "en": "Your check-in guide, on your phone"
    },
    "description": {
      "ar": "العنوان وكود الباب وبيانات الواي فاي تصلك قبل وصولك.",
      "en": "The address, door code and Wi-Fi details reach you before you arrive."
    },
    "imageId": null
  }
]
```

**Answer:** `200`. `content`, `published`, `hasDraft`, and who saved and published it.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Save the empty screens

`PUT /api/content/manage/emptyScreens`

**Who can call it:** Staff with `content:edit`.

Send the whole page. It is saved as a draft until you publish it.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `[].key` | `no_results`, `no_bookings`, `no_favorites`, `no_internet` | yes |  |
| `[].title` | text in each language, as in `{ "ar", "en", "fr" }` | yes | 1 to 80 characters |
| `[].description` | text in each language, as in `{ "ar", "en", "fr" }` | yes | 0 to 300 characters |

**Example**

```http
PUT /api/content/manage/emptyScreens
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

[
  {
    "key": "no_results",
    "title": {
      "ar": "لا توجد شقق متاحة",
      "en": "No apartments available"
    },
    "description": {
      "ar": "جرّب تغيير التواريخ أو المنطقة، أو احذف بعض الفلاتر لعرض شقق أكثر.",
      "en": "Try changing your dates or area, or remove some filters to see more apartments."
    }
  },
  {
    "key": "no_bookings",
    "title": {
      "ar": "لا توجد حجوزات بعد",
      "en": "No bookings yet"
    },
    "description": {
      "ar": "بعد الحجز ستظهر هنا تفاصيل إقامتك ودليل الوصول وكود الباب.",
      "en": "Once you book, your stay details, check-in guide and door code will appear here."
    }
  },
  {
    "key": "no_favorites",
    "title": {
      "ar": "لا توجد شقق محفوظة",
      "en": "No saved apartments"
    },
    "description": {
      "ar": "اضغط على القلب في أي شقة تعجبك لتجدها بسهولة لاحقًا.",
      "en": "Tap the heart on any apartment you like to find it easily later."
    }
  },
  {
    "key": "no_internet",
    "title": {
      "ar": "لا يوجد اتصال بالإنترنت",
      "en": "No internet connection"
    },
    "description": {
      "ar": "تحقق من الواي فاي أو بيانات الهاتف وحاول مرة أخرى.",
      "en": "Check your Wi-Fi or mobile data and try again."
    }
  }
]
```

**Answer:** `200`. `content`, `published`, `hasDraft`, and who saved and published it.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Save the search filters

`PUT /api/content/manage/search`

**Who can call it:** Staff with `content:edit`.

Send the whole page. It is saved as a draft until you publish it.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `price` | object | yes |  |
| `price.on` | `true` or `false` | yes |  |
| `price.min` | whole number | yes | 0 to 10000000 |
| `price.max` | whole number | yes | Up to 10000000 |
| `bedrooms` | `true` or `false` | yes |  |
| `amenities` | `true` or `false` | yes |  |
| `rating` | `true` or `false` | yes |  |
| `defaultOrder` | `recommended`, `price_asc`, `price_desc`, `rating` | yes |  |

**Example**

```http
PUT /api/content/manage/search
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "price": {
    "on": true,
    "min": 1500,
    "max": 6000
  },
  "bedrooms": true,
  "amenities": true,
  "rating": false,
  "defaultOrder": "recommended"
}
```

**Answer:** `200`. `content`, `published`, `hasDraft`, and who saved and published it.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Save the house rules

`PUT /api/content/manage/houseRules`

**Who can call it:** Staff with `content:edit`.

Send the whole page. It is saved as a draft until you publish it.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `[].visible` | `true` or `false` | yes |  |
| `[].text` | text in each language, as in `{ "ar", "en", "fr" }` | yes | 1 to 200 characters |

**Example**

```http
PUT /api/content/manage/houseRules
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

[
  {
    "visible": true,
    "text": {
      "ar": "ممنوع التدخين",
      "en": "No smoking"
    }
  },
  {
    "visible": true,
    "text": {
      "ar": "ممنوع إقامة الحفلات",
      "en": "No parties"
    }
  },
  {
    "visible": true,
    "text": {
      "ar": "عدد الضيوف مطابق للحجز",
      "en": "The number of guests must match the booking"
    }
  }
]
```

**Answer:** `200`. `content`, `published`, `hasDraft`, and who saved and published it.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Save the questions and answers

`PUT /api/content/manage/faq`

**Who can call it:** Staff with `content:edit`.

Send the whole page. It is saved as a draft until you publish it.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `[].visible` | `true` or `false` | yes |  |
| `[].section` | `booking`, `payment`, `check_in`, `cars`, `account` | yes |  |
| `[].question` | text in each language, as in `{ "ar", "en", "fr" }` | yes | 1 to 200 characters |
| `[].answer` | text in each language, as in `{ "ar", "en", "fr" }` | yes | 1 to 3000 characters |

**Example**

```http
PUT /api/content/manage/faq
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

[
  {
    "visible": true,
    "section": "check_in",
    "question": {
      "ar": "كيف أحصل على كود الباب؟",
      "en": "How do I get the door code?"
    },
    "answer": {
      "ar": "كود الباب موجود في «دليل الوصول» داخل حجوزاتي، ويتغير مع كل ضيف.",
      "en": "The door code is in “Check-in guide” under My bookings, and it changes with every guest."
    }
  },
  {
    "visible": true,
    "section": "payment",
    "question": {
      "ar": "متى أسترد المبلغ إذا ألغيت الحجز؟",
      "en": "When will I get my refund if I cancel?"
    },
    "answer": {
      "ar": "الإلغاء مجاني حتى {freeCancelHours} ساعة قبل الوصول، ويعود المبلغ إلى نفس وسيلة الدفع خلال {refundDaysFrom} إلى {refundDaysTo} أيام عمل.",
      "en": "Cancelling is free up to {freeCancelHours} hours before arrival. The money goes back to the same payment method in {refundDaysFrom} to {refundDaysTo} working days."
    }
  },
  {
    "visible": true,
    "section": "booking",
    "question": {
      "ar": "هل يمكنني تمديد إقامتي؟",
      "en": "Can I extend my stay?"
    },
    "answer": {
      "ar": "نعم، إذا كانت الشقة متاحة. اطلب التمديد من تفاصيل الحجز حتى الساعة {extendUntilTime} يوم المغادرة.",
      "en": "Yes, if the apartment is free. Ask for it in your booking details until {extendUntilTime} on the check-out day."
    }
  }
]
```

**Answer:** `200`. `content`, `published`, `hasDraft`, and who saved and published it.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Save the policies

`PUT /api/content/manage/policies`

**Who can call it:** Staff with `content:edit`.

Send the whole page. It is saved as a draft until you publish it.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `askToAcceptAgain` | `true` or `false` | yes | Guests accept again when the published text changes |
| `items` | list of object | yes |  |
| `items[].key` | `booking_and_payment`, `check_in_and_check_out`, `house_rules`, `cancellation_and_refunds`, `liability`, `privacy` | yes |  |
| `items[].title` | text in each language, as in `{ "ar", "en", "fr" }` | yes | 1 to 100 characters |
| `items[].body` | text in each language, as in `{ "ar", "en", "fr" }` | yes | 0 to 20000 characters |

**Example**

```http
PUT /api/content/manage/policies
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "askToAcceptAgain": true,
  "items": [
    {
      "key": "booking_and_payment",
      "title": {
        "ar": "الحجز والدفع",
        "en": "Booking and payment"
      },
      "body": {
        "ar": "يتأكد الحجز بعد إتمام الدفع الكامل أونلاين عبر Paymob، ويصلك التأكيد على بريدك الإلكتروني.",
        "en": "Bookings are confirmed once full online payment is completed via Paymob, and a confirmation is sent to your email."
      }
    },
    {
      "key": "check_in_and_check_out",
      "title": {
        "ar": "الوصول والمغادرة",
        "en": "Check-in and check-out"
      },
      "body": {
        "ar": "يبدأ الوصول الساعة {checkInTime}، والمغادرة قبل الساعة {checkOutTime} ما لم يُتفق على غير ذلك.",
        "en": "Check-in starts at {checkInTime} and check-out is before {checkOutTime} unless agreed otherwise."
      }
    },
    {
      "key": "house_rules",
      "title": {
        "ar": "قواعد الشقة",
        "en": "House rules"
      },
      "body": {
        "ar": "ممنوع التدخين وإقامة الحفلات، ويجب أن يطابق عدد الضيوف الحجز.",
        "en": "No smoking or parties, and the number of guests must match the booking."
      }
    },
    {
      "key": "cancellation_and_refunds",
      "title": {
        "ar": "الإلغاء والاسترداد",
        "en": "Cancellation and refunds"
      },
      "body": {
        "ar": "الإلغاء مجاني حتى {freeCancelHours} ساعة قبل الوصول، وبعدها يُحتسب سعر ليلة واحدة.",
        "en": "Free cancellation up to {freeCancelHours} hours before check-in. After that, one night is charged."
      }
    },
    {
      "key": "liability",
      "title": {
        "ar": "المسؤولية",
        "en": "Liability"
      },
      "body": {
        "ar": "الضيف مسؤول عن أي تلف يحدث خلال الإقامة حسب تقدير فريق رويال رينت.",
        "en": "Guests are responsible for any damage during the stay, as assessed by the Royal Rent team."
      }
    },
    {
      "key": "privacy",
      "title": {
        "ar": "الخصوصية",
        "en": "Privacy"
      },
      "body": {
        "ar": "",
        "en": ""
      }
    }
  ]
}
```

**Answer:** `200`. `content`, `published`, `hasDraft`, and who saved and published it.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Save the logo, colours and splash screen

`PUT /api/content/manage/identity`

**Who can call it:** Staff with `content:edit`.

Send the whole page. It is saved as a draft until you publish it.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `logoOnLight` | object | yes |  |
| `logoOnLight.imageId` | id or null | yes |  |
| `logoOnDark` | object | yes |  |
| `logoOnDark.imageId` | id or null | yes |  |
| `colours` | object | yes |  |
| `colours.primary` | text | yes |  |
| `colours.background` | text | yes |  |
| `colours.surfaces` | text | yes |  |
| `colours.accent` | text | yes |  |
| `colours.secondaryText` | text | yes |  |
| `splash` | object | yes |  |
| `splash.text` | text in each language, as in `{ "ar", "en", "fr" }` | yes | 0 to 80 characters |
| `splash.seconds` | number | yes | 0.5 to 5 |
| `whatsappButton` | `true` or `false` | yes |  |
| `apartmentBadges` | `true` or `false` | yes |  |
| `welcomeScreens` | `true` or `false` | yes |  |

**Example**

```http
PUT /api/content/manage/identity
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "logoOnLight": {
    "imageId": null
  },
  "logoOnDark": {
    "imageId": null
  },
  "colours": {
    "primary": "#0A0A0A",
    "background": "#FFFFFF",
    "surfaces": "#F3F2EE",
    "accent": "#B08D57",
    "secondaryText": "#5C584F"
  },
  "splash": {
    "text": {
      "ar": "شقق فندقية وسيارات فاخرة",
      "en": "Serviced apartments & luxury cars"
    },
    "seconds": 2
  },
  "whatsappButton": true,
  "apartmentBadges": true,
  "welcomeScreens": true
}
```

**Answer:** `200`. `content`, `published`, `hasDraft`, and who saved and published it.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Save the app settings and languages

`PUT /api/content/manage/settings`

**Who can call it:** Staff with `settings:manage`.

Send the whole page. It is live at once.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `contact` | object | yes |  |
| `contact.whatsapp` | text | yes |  |
| `contact.phone` | text | yes |  |
| `contact.email` | email | yes |  |
| `contact.address` | text in each language, as in `{ "ar", "en", "fr" }` | yes | 0 to 200 characters |
| `languages` | object | yes | The languages of the app. Add one by its two-letter code, as in `"fr": true` |
| `signIn` | object | yes |  |
| `signIn.google` | `false` | yes |  |
| `signIn.apple` | `false` | yes |  |
| `signIn.emailCode` | `true` | yes |  |
| `signIn.browseWithoutAccount` | `true` or `false` | yes |  |
| `payments` | object | yes |  |
| `payments.cards` | `true` or `false` | yes |  |
| `payments.wallets` | `true` or `false` | yes |  |
| `payments.saveCard` | `true` or `false` | yes |  |
| `version` | object | yes |  |
| `version.ios` | text | yes |  |
| `version.android` | text | yes |  |
| `version.required` | `true` or `false` | yes |  |
| `maintenance` | object | yes |  |
| `maintenance.on` | `true` or `false` | yes |  |
| `maintenance.message` | text in each language, as in `{ "ar", "en", "fr" }` | yes | 1 to 300 characters |

**Example**

```http
PUT /api/content/manage/settings
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "contact": {
    "whatsapp": "01011771113",
    "phone": "+20 101 177 1113",
    "email": "stay@royalrentgroup.com",
    "address": {
      "ar": "كلوف مول، القاهرة الجديدة",
      "en": "Clove Mall, New Cairo"
    }
  },
  "languages": {
    "ar": true,
    "en": true,
    "fr": true
  },
  "signIn": {
    "google": false,
    "apple": false,
    "emailCode": true,
    "browseWithoutAccount": true
  },
  "payments": {
    "cards": true,
    "wallets": true,
    "saveCard": true
  },
  "version": {
    "ios": "1.0.0",
    "android": "1.0.0",
    "required": false
  },
  "maintenance": {
    "on": false,
    "message": {
      "ar": "الحجز متوقف مؤقتًا للصيانة. حاول مرة أخرى بعد قليل.",
      "en": "Booking is paused for maintenance. Please try again soon."
    }
  }
}
```

**Answer:** `200`. `content`, `published`, `hasDraft`, and who saved and published it.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Save the email sender and WhatsApp message

`PUT /api/content/manage/messaging`

**Who can call it:** Staff with `content:edit`.

Send the whole page. It is live at once.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `senderName` | text | yes | 1 to 60 characters |
| `replyTo` | `` or email | yes |  |
| `whatsapp` | object | yes |  |
| `whatsapp.on` | `true` or `false` | yes |  |
| `whatsapp.message` | text in each language, as in `{ "ar", "en", "fr" }` | yes | 0 to 500 characters |

**Example**

```http
PUT /api/content/manage/messaging
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "senderName": "Royal Rent",
  "replyTo": "",
  "whatsapp": {
    "on": true,
    "message": {
      "ar": "مرحبًا رويال رينت، لدي استفسار",
      "en": "Hello Royal Rent, I have a question"
    }
  }
}
```

**Answer:** `200`. `content`, `published`, `hasDraft`, and who saved and published it.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Publish a draft

`POST /api/content/manage/:key/publish`

**Who can call it:** Staff with `content:edit` or `settings:manage`.

**In the path**

- `key`: One of `home`, `welcome`, `emptyScreens`, `search`, `houseRules`, `faq`, `policies`, `identity`, `settings`, `messaging`

**Example**

```http
POST /api/content/manage/{key}/publish
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `content`, `published`, `hasDraft`, and who saved and published it.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: There is nothing to publish

### Drop a draft

`DELETE /api/content/manage/:key/draft`

**Who can call it:** Staff with `content:edit` or `settings:manage`.

**In the path**

- `key`: One of `home`, `welcome`, `emptyScreens`, `search`, `houseRules`, `faq`, `policies`, `identity`, `settings`, `messaging`

**Example**

```http
DELETE /api/content/manage/{key}/draft
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `content`, `published`, `hasDraft`, and who saved and published it.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

### The original content of a page

`GET /api/content/manage/:key/original`

**Who can call it:** Staff with `content:edit` or `settings:manage`.

**In the path**

- `key`: One of `home`, `welcome`, `emptyScreens`, `search`, `houseRules`, `faq`, `policies`, `identity`, `settings`, `messaging`

**Example**

```http
GET /api/content/manage/{key}/original
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. The content, to save again if you want it back.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

### Values that texts can use

`GET /api/content/rule-values`

**Who can call it:** Staff with `content:edit`.

**Example**

```http
GET /api/content/rule-values
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. Each `token`, such as `checkInTime`, and what it shows in every language.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

## The app's texts

### Load the list from the app's code

`POST /api/content/texts/import`

**Who can call it:** Staff with `settings:manage`.

Texts take `ar`, `en` and any other language by its code. Texts that staff changed are kept.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `texts` | list of text in each language, as in `{ "ar", "en", "fr" }` | yes | Up to 2000 characters |

**Example**

```http
POST /api/content/texts/import
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "texts": [
    {
      "key": "booking.book",
      "section": "booking",
      "name": "Book button",
      "place": "Apartment page",
      "ar": "احجز الآن",
      "en": "Book now",
      "fr": "Réserver"
    }
  ]
}
```

**Answer:** `200`. How many were `added` and `updated`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### List and search the texts

`GET /api/content/texts/manage`

**Who can call it:** Staff with `content:edit`.

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `tab` | `all`, `untranslated`, `edited` |  | `untranslated` lists texts that miss one of the app's languages. `all` when left out |
| `section` | `welcome`, `home`, `apartment`, `booking`, `stays`, `cars`, `account`, `errors`, `buttons` |  |  |
| `q` | text |  | Text in the key, the name or the words. Up to 100 characters |
| `page` | whole number |  | At least 1. `1` when left out |

**Example**

```http
GET /api/content/texts/manage?tab=untranslated&page=1
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `sections`, `waitingToPublish`, `total`, `page`, `pages` and `texts`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Change a text

`PATCH /api/content/texts/manage/:key`

**Who can call it:** Staff with `content:edit`.

Texts take `ar`, `en` and any other language by its code. Send only the languages that change. It is saved as a draft. Keep variables such as `{name}` in the text.

**In the path**

- `key`: The key of the text, such as `booking.book`

**Body**

An object with a language code for each text, as in the example.

**Example**

```http
PATCH /api/content/texts/manage/{key}
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "en": "Book it",
  "fr": "Réserver"
}
```

**Answer:** `200`. The text.

**Errors**

- `400`: A variable is missing, or a code isn't a language
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

### Publish every edited text

`POST /api/content/texts/publish`

**Who can call it:** Staff with `content:edit`.

**Example**

```http
POST /api/content/texts/publish
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. How many were `published`.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Go back to the original words

`POST /api/content/texts/restore`

**Who can call it:** Staff with `content:edit`.

Saved as drafts. Languages that the app's own list doesn't have are kept.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `keys` | list of text | yes | 1 to 2000 items |

**Example**

```http
POST /api/content/texts/restore
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "keys": [
    "booking.book"
  ]
}
```

**Answer:** `200`. The texts.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

## Notifications

### My notifications

`GET /api/notifications`

**Who can call it:** A signed-in guest.

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `page` | whole number |  | At least 1. `1` when left out |

**Example**

```http
GET /api/notifications?page=1
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `unread`, `total`, `page`, `pages` and `notifications`. `opens` says what a tap opens.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since

### Mark as read

`POST /api/notifications/read`

**Who can call it:** A signed-in guest.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `ids` | list of id |  | Left out, all of them are marked. Up to 100 items |

**Example**

```http
POST /api/notifications/read
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "ids": [
    "65f1c0ffee0000000000a001"
  ]
}
```

**Answer:** `200`. `message`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since

### Automatic messages

`GET /api/notifications/messages`

**Who can call it:** Staff with `content:edit`.

**Example**

```http
GET /api/notifications/messages
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. Each `key` with its `variables`, and the texts and switch of `app` and `email`.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Change an automatic message

`PATCH /api/notifications/messages/:key`

**Who can call it:** Staff with `content:edit`.

Texts take `ar`, `en` and any other language by its code. Send only what changes. An empty text removes an added language.

**In the path**

- `key`: One of `sign_in_code`, `booking_confirmed`, `car_confirmed`, `payment_received`, `change_to_pay`, `change_applied`, `request_declined`, `booking_cancelled`, `guide_ready`, `arrival_reminder`, `driver_details`, `checkout_reminder`, `rate_stay`, `finish_booking`, `id_accepted`, `id_declined`

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `app` | object |  |  |
| `app.on` | `true` or `false` |  |  |
| `app.title` | text in each language, as in `{ "ar", "en", "fr" }` |  | 1 to 150 characters |
| `app.body` | text in each language, as in `{ "ar", "en", "fr" }` |  | 1 to 500 characters |
| `email` | object |  |  |
| `email.on` | `true` or `false` |  |  |
| `email.subject` | text in each language, as in `{ "ar", "en", "fr" }` |  | 1 to 200 characters |
| `email.body` | text in each language, as in `{ "ar", "en", "fr" }` |  | 1 to 5000 characters |

**Example**

```http
PATCH /api/notifications/messages/{key}
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "app": {
    "title": {
      "fr": "Votre réservation est confirmée"
    },
    "body": {
      "fr": "Réservation {Booking no.} · {Apartment}"
    }
  },
  "email": {
    "on": true
  }
}
```

**Answer:** `200`. The message.

**Errors**

- `400`: A variable can't be used here (`variables` lists those that can), or it isn't sent this way
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: The sign-in email can't be turned off

### Restore an automatic message

`DELETE /api/notifications/messages/:key`

**Who can call it:** Staff with `content:edit`.

**In the path**

- `key`: One of `sign_in_code`, `booking_confirmed`, `car_confirmed`, `payment_received`, `change_to_pay`, `change_applied`, `request_declined`, `booking_cancelled`, `guide_ready`, `arrival_reminder`, `driver_details`, `checkout_reminder`, `rate_stay`, `finish_booking`, `id_accepted`, `id_declined`

**Example**

```http
DELETE /api/notifications/messages/{key}
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. The message with its original texts.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

### Send a test to my email

`POST /api/notifications/messages/:key/test`

**Who can call it:** Staff with `content:edit`.

**In the path**

- `key`: One of `sign_in_code`, `booking_confirmed`, `car_confirmed`, `payment_received`, `change_to_pay`, `change_applied`, `request_declined`, `booking_cancelled`, `guide_ready`, `arrival_reminder`, `driver_details`, `checkout_reminder`, `rate_stay`, `finish_booking`, `id_accepted`, `id_declined`

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `language` | text |  | A two-letter language code, such as ar, en or fr. `en` when left out |

**Example**

```http
POST /api/notifications/messages/{key}/test
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "language": "fr"
}
```

**Answer:** `200`. `message`.

**Errors**

- `400`: This message isn't sent by email
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `502`: The email could not be sent

### How many guests a notification would reach

`GET /api/notifications/audience`

**Who can call it:** Staff with `content:edit`.

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `audience` | `offers`, `upcoming` | yes |  |
| `language` | text |  | The languages it is written in, with commas between them. Left out, Arabic and English. `both` when left out |

**Example**

```http
GET /api/notifications/audience?audience=offers&language=ar,en,fr
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `guests`, the number.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Notifications that staff wrote

`GET /api/notifications/campaigns`

**Who can call it:** Staff with `content:edit`.

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `page` | whole number |  | At least 1. `1` when left out |

**Example**

```http
GET /api/notifications/campaigns?page=1
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `total`, `page`, `pages` and `campaigns`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Write a notification

`POST /api/notifications/campaigns`

**Who can call it:** Staff with `content:edit`.

Texts take `ar`, `en` and any other language by its code. Each language needs both a title and a body. It reaches the guests who use one of these languages. With English, it also reaches guests who use an added language that is missing.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `title` | text in each language, as in `{ "ar", "en", "fr" }` | yes | Up to 150 characters |
| `body` | text in each language, as in `{ "ar", "en", "fr" }` | yes | Up to 500 characters |
| `audience` | `offers`, `upcoming`, `selected` | yes | `offers`: guests who accept offers. `upcoming`: guests with a stay ahead. `selected` needs `guestIds` |
| `guestIds` | list of id |  | Up to 5000 items |
| `opens` | object |  | What a tap opens. `apartment` needs its `id` |
| `opens.screen` | `home`, `booking`, `guide`, `review`, `car_booking`, `id`, `search`, `apartment`, `cars` | yes |  |
| `opens.id` | text |  | Up to 100 characters |
| `sendAt` | date and time |  | Left out, it leaves within a minute |

**Example**

```http
POST /api/notifications/campaigns
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "title": {
    "ar": "رأس السنة في التجمع",
    "en": "New Year in New Cairo",
    "fr": "Nouvel An au Caire"
  },
  "body": {
    "ar": "احجز الآن",
    "en": "Book now",
    "fr": "Réservez"
  },
  "audience": "offers",
  "opens": {
    "screen": "search"
  },
  "sendAt": "2026-12-29T17:00:00Z"
}
```

**Answer:** `201`. The notification.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Cancel a scheduled notification

`DELETE /api/notifications/campaigns/:id`

**Who can call it:** Staff with `content:edit`.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
DELETE /api/notifications/campaigns/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. The notification.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: It was already sent

## Payments

### List payments and refunds

`GET /api/payments`

**Who can call it:** Staff with `payments:view`.

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `period` | `week`, `month`, `quarter`, `year`, `custom` |  | `month` when left out. `custom` needs `from` and `to`. `month` when left out |
| `from` | text |  | A day in Cairo, such as 2026-12-24 |
| `to` | text |  | The last day, included |
| `tab` | `all`, `successful`, `pending`, `refunds` |  | `all` when left out |
| `q` | text |  | Text to search for. Up to 100 characters |
| `page` | whole number |  | At least 1. `1` when left out |

**Example**

```http
GET /api/payments?tab=all&period=month&page=1
Authorization: Bearer ACCESS_TOKEN
X-Locale: ar
```

**Answer:** `200`. `period`, `stats`, `total`, `page`, `pages` and `transactions`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Receipt

`GET /api/payments/:number/receipt`

**Who can call it:** Staff with `payments:view`.

**In the path**

- `number`: The payment's number, such as `PM-10042`

**Example**

```http
GET /api/payments/{number}/receipt
Authorization: Bearer ACCESS_TOKEN
X-Locale: ar
```

**Answer:** `200`. A PDF file.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

### Mark a refund as sent

`POST /api/payments/refunds/:id/sent`

**Who can call it:** Staff with `refunds:approve`.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
POST /api/payments/refunds/65f1c0ffee0000000000a001/sent
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `message`.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
- `409`: It was already sent

## Reports

The words in the files are in Arabic when `X-Locale` is `ar`, and in English otherwise.

### Count that the app was opened

`POST /api/reports/visits`

**Who can call it:** Anyone, without signing in.

Send it once when the app opens, and again with `viewed` when the guest opens an apartment or a car.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `deviceId` | text | yes | A random value that the app makes on first use and keeps |
| `platform` | `ios`, `android` | yes |  |
| `viewed` | `true` or `false` |  | `false` when left out |

**Example**

```http
POST /api/reports/visits
Content-Type: application/json

{
  "deviceId": "3f0c9a52-device",
  "platform": "ios",
  "viewed": true
}
```

**Answer:** `204`. Nothing.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`

### The dashboard's home page

`GET /api/reports/overview`

**Who can call it:** Any signed-in staff member.

**Example**

```http
GET /api/reports/overview
Authorization: Bearer ACCESS_TOKEN
X-Locale: ar
```

**Answer:** `200`. Revenue, bookings, occupancy, guests, tasks and today's arrivals. Parts that need another permission are `null`.

**Errors**

- `401`: Not signed in, or signed out since

### Report of a period

`GET /api/reports`

**Who can call it:** Staff with `payments:view`.

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `period` | `week`, `month`, `quarter`, `year`, `custom` |  | `month` when left out. `custom` needs `from` and `to`. `month` when left out |
| `from` | text |  | A day in Cairo, such as 2026-12-24 |
| `to` | text |  | The last day, included |

**Example**

```http
GET /api/reports?period=custom&from=2026-12-01&to=2026-12-31
Authorization: Bearer ACCESS_TOKEN
X-Locale: ar
```

**Answer:** `200`. Revenue, nights, steps to payment, sources, methods and devices.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### The full report

`GET /api/reports/report.pdf`

**Who can call it:** Staff with `payments:view`.

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `period` | `week`, `month`, `quarter`, `year`, `custom` |  | `month` when left out. `custom` needs `from` and `to`. `month` when left out |
| `from` | text |  | A day in Cairo, such as 2026-12-24 |
| `to` | text |  | The last day, included |

**Example**

```http
GET /api/reports/report.pdf?period=custom&from=2026-12-01&to=2026-12-31
Authorization: Bearer ACCESS_TOKEN
X-Locale: ar
```

**Answer:** `200`. A PDF file.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Occupancy of each apartment

`GET /api/reports/occupancy.pdf`

**Who can call it:** Staff with `bookings:manage` or `payments:view`.

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `period` | `week`, `month`, `quarter`, `year`, `custom` |  | `month` when left out. `custom` needs `from` and `to`. `month` when left out |
| `from` | text |  | A day in Cairo, such as 2026-12-24 |
| `to` | text |  | The last day, included |

**Example**

```http
GET /api/reports/occupancy.pdf?period=custom&from=2026-12-01&to=2026-12-31
Authorization: Bearer ACCESS_TOKEN
X-Locale: ar
```

**Answer:** `200`. A PDF file.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Bookings made in the period

`GET /api/reports/bookings.xlsx`

**Who can call it:** Staff with `bookings:manage` or `payments:view`.

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `period` | `week`, `month`, `quarter`, `year`, `custom` |  | `month` when left out. `custom` needs `from` and `to`. `month` when left out |
| `from` | text |  | A day in Cairo, such as 2026-12-24 |
| `to` | text |  | The last day, included |

**Example**

```http
GET /api/reports/bookings.xlsx?period=custom&from=2026-12-01&to=2026-12-31
Authorization: Bearer ACCESS_TOKEN
X-Locale: ar
```

**Answer:** `200`. An Excel file.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Payments and refunds of the period

`GET /api/reports/payments.xlsx`

**Who can call it:** Staff with `payments:view`.

**After the `?`**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `period` | `week`, `month`, `quarter`, `year`, `custom` |  | `month` when left out. `custom` needs `from` and `to`. `month` when left out |
| `from` | text |  | A day in Cairo, such as 2026-12-24 |
| `to` | text |  | The last day, included |

**Example**

```http
GET /api/reports/payments.xlsx?period=custom&from=2026-12-01&to=2026-12-31
Authorization: Bearer ACCESS_TOKEN
X-Locale: ar
```

**Answer:** `200`. An Excel file.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### All guest accounts

`GET /api/reports/guests.xlsx`

**Who can call it:** Staff with `bookings:manage`.

**Example**

```http
GET /api/reports/guests.xlsx
Authorization: Bearer ACCESS_TOKEN
X-Locale: ar
```

**Answer:** `200`. An Excel file.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

## Older onboarding screens

They still work, but the app design uses `welcome` from `GET /api/content`.

### All onboarding screens

`GET /api/preferences/onboarding`

**Who can call it:** Anyone, without signing in.

With `?lang=fr`, only the visible screens of that language, in order.

**Example**

```http
GET /api/preferences/onboarding
```

**Answer:** `200`. A list of screens.

**Errors**

- `404`: There are none yet

### The first screen of a language

`GET /api/preferences/onboarding/:lang`

**Who can call it:** Anyone, without signing in.

**In the path**

- `lang`: The language code, such as `fr`

**Example**

```http
GET /api/preferences/onboarding/{lang}
```

**Answer:** `200`. One screen.

**Errors**

- `404`: Not found

### Add an onboarding screen

`POST /api/preferences/onboarding`

**Who can call it:** Staff with `content:edit`.

`X-Locale` is required and says the language of the screen. Any language works.

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `image` | text |  | A link to the picture. Up to 2000 characters |
| `title` | text |  | Up to 200 characters |
| `desc` | text |  | Up to 1000 characters |

**Example**

```http
POST /api/preferences/onboarding
Authorization: Bearer ACCESS_TOKEN
X-Locale: ar
Content-Type: application/json

{
  "image": "https://example.com/onboarding.png",
  "title": "Bienvenue",
  "desc": "Bienvenue chez Royal Rent"
}
```

**Answer:** `200`. All the screens. The first one ever answers with `201`.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission

### Change an onboarding screen

`PUT /api/preferences/onboarding/:id`

**Who can call it:** Staff with `content:edit`.

Send only the fields that change.

**In the path**

- `id`: The `_id` of the item

**Body**

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `image` | text |  | Up to 2000 characters |
| `title` | text |  | Up to 200 characters |
| `desc` | text |  | Up to 1000 characters |
| `visible` | `true` or `false` |  |  |
| `sortOrder` | whole number |  | At least 0 |

**Example**

```http
PUT /api/preferences/onboarding/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
Content-Type: application/json

{
  "visible": true,
  "sortOrder": 1
}
```

**Answer:** `200`. The screen.

**Errors**

- `400`: A field isn't valid. `errors` lists each `field` and `message`
- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found

### Delete an onboarding screen

`DELETE /api/preferences/onboarding/:id`

**Who can call it:** Staff with `content:edit`.

**In the path**

- `id`: The `_id` of the item

**Example**

```http
DELETE /api/preferences/onboarding/65f1c0ffee0000000000a001
Authorization: Bearer ACCESS_TOKEN
```

**Answer:** `200`. `message`.

**Errors**

- `401`: Not signed in, or signed out since
- `403`: The account doesn't have this permission
- `404`: Not found
