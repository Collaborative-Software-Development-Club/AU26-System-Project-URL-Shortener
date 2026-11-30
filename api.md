# Backend API

In all cases, 400 (Bad Request) or 500 (Internal Server Error) may be returned in addition to the error codes listed.

> Blockquotes are JSON

<br>

## Create short code for a URL
POST /api/shorten

**Request Body**: `multipart/form-data`

url: string, <1000 characters

**Response Body**: `application/json`

> code: string

**Errors**:

Rate limit hit: HTTP 429, will include `Retry-After` header

<br>

## Get password hashing information for user
GET /api/hash-information

**Query Parameters**:

username: string

**Response**: `application/json`

> salt: base64\
> The salt used client-side in the PBKDF2 algorithm. Usually 128 bits in length.

**Errors**:

User not found: HTTP 404

Rate limit hit: HTTP 429, will include `Retry-After` header

<br>

## Log in
POST /api/login

**Request Body**: `application/json`

> username: string
>
> hash: base64, 256 bits\
> PBKDF2 hash of password

**Response**: HTTP 204

**Set Cookies**:

__Host-session: A token that proves the user is logged in.

logged-in: empty string\
Expires slightly before `__Host-session`. Not `HTTPOnly`.

**Errors**:

Incorrect username or password: HTTP 401

Rate limit hit: HTTP 429, will include `Retry-After` header

<br>

## Create account
POST /api/create-account

**Request Body**: `application/json`

> username: string, <64 characters
>
> hash: base64, 256 bits\
> PBKDF2 hash of password.
>
> salt: base64, <64 characters\
> The salt used client-side in the PBKDF2 algorithm. Usually 128 bits in length.

**Response**: HTTP 204

**Set Cookies**:

__Host-session: A token that proves the user is logged in.

logged-in: empty string\
Expires slightly before `__Host-session`. Not `HTTPOnly`.

**Errors**:

Username taken: HTTP 409

Rate limit hit: HTTP 429, will include `Retry-After` header

<br>

## Log out
POST /api/logout

**Response**: HTTP 204

**Delete Cookies**:
- __Host-session
- logged-in

<br>

## List URLs for user
GET /api/urls

**Query Parameters**:

page: optional number

**Authentication**: Valid session cookie required

**Response**: `application/json`

> urls: array\
> Sorted descending by create_time. Will return 50 per page.
>
>> code: string
>>
>> url: string
>>
>> description: string | null
>>
>> create_time: number

**Errors**:

Invalid or missing session: HTTP 401

<br>

## Update a URL
PATCH /api/urls/`code`

**Authentication**: Valid session cookie required

**Request Body**: `application/json`

> description: optional string | null
> A helpful description for this URL.
>
> url: optional string
> Update the URL the code points to.

**Response**: HTTP 204

**Errors**:

Invalid or missing session: HTTP 401

User does not own URL: HTTP 403

URL not found: HTTP 404

<br>

## Delete a URL
DELETE /api/urls/`code`

**Authentication**: Valid session cookie required

**Response**: HTTP 204

**Errors**:

Invalid or missing session: HTTP 401

User does not own URL: HTTP 403

URL not found: HTTP 404

<br>

## Redirect to URL by code
GET /`code`

**Response**: HTTP 302

**Errors**:

URL not found: HTTP 404, displays single-page app with not-found page
## URL click analytics

`GET /api/user/urls/:code/analytics` requires a valid session and ownership of the
URL. It returns 401 without a session, 404 for a missing or unowned URL, and 503
when analytics cannot be queried. No date or pagination parameters are required.

The response contains `start` and `end` ISO timestamps, `daily` entries with
`date` (UTC YYYY-MM-DD) and `count`, `locations` with country, city, latitude,
longitude and count, and `browsers` with browser and count. All queries cover the
same trailing three calendar months, with month-end clamping. Daily buckets are
ordered and zero-filled; the boundary days can be partial. The one-week chart
view displays the last seven UTC dates without changing the map or browser range.
Locations are limited to the 1,000 most frequent groups and browsers to the top
20 groups. Counts are estimates and ingestion may be delayed.

Redirects record a browser family in `blob2` instead of the raw user agent.
Classification is best effort: browsers that mask their identity cannot always
be distinguished. This schema assumes a fresh dataset; no legacy conversion is
performed.

The implementation follows Cloudflare's [three-month retention limit](https://developers.cloudflare.com/analytics/analytics-engine/limits/)
and [Analytics SQL time buckets and sampling rules](https://developers.cloudflare.com/analytics/sql-api/sql-reference/functions/).
The Workers Analytics SQL binding uses the newer Analytics SQL dialect, where
`COUNT(*)` already applies sample weights, rather than the separate legacy
Analytics Engine HTTP SQL API that requires explicit `_sample_interval` weights.
