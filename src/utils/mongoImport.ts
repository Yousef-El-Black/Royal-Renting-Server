import { getTableColumns, sql } from "drizzle-orm";
import { MySqlTable } from "drizzle-orm/mysql-core";
import { Db, Document, GridFSBucket, MongoClient } from "mongodb";
import { db } from "../db";
import { isDuplicate } from "../db/queries";
import AccountDeletionsTable from "../models/accountDeletions.model";
import AmenitiesTable from "../models/amenities.model";
import ApartmentsTable from "../models/apartments.model";
import AppTextsTable from "../models/appTexts.model";
import AppVisitsTable from "../models/appVisits.model";
import AreasTable from "../models/areas.model";
import BlocksTable from "../models/blocks.model";
import BookingRulesTable from "../models/bookingRules.model";
import BookingsTable from "../models/bookings.model";
import CampaignsTable from "../models/campaigns.model";
import CarBlocksTable from "../models/carBlocks.model";
import CarBookingsTable from "../models/carBookings.model";
import CarTypesTable from "../models/carTypes.model";
import CarsTable from "../models/cars.model";
import ChangeRequestsTable from "../models/changeRequests.model";
import ContentTable from "../models/content.model";
import CountersTable from "../models/counters.model";
import DriversTable from "../models/drivers.model";
import FavoritesTable from "../models/favorites.model";
import GuestsTable from "../models/guests.model";
import IdDocumentsTable, { IdPhotosTable } from "../models/idDocuments.model";
import ImagesTable from "../models/images.model";
import MessageTemplatesTable from "../models/messageTemplates.model";
import NightsTable from "../models/nights.model";
import NotificationsTable from "../models/notifications.model";
import PaymentsTable from "../models/payments.model";
import PolicyVersionsTable from "../models/policyVersions.model";
import OnboardingTable from "../models/preferences.model";
import ReviewsTable from "../models/reviews.model";
import RolesTable from "../models/roles.model";
import RuleChangesTable from "../models/ruleChanges.model";
import SchedulesTable from "../models/schedules.model";
import SessionsTable from "../models/sessions.model";
import SignInCodesTable from "../models/signInCodes.model";
import StaffTable from "../models/staff.model";

// The server used MongoDB before MySQL. While DB_URI still has the address of
// that database, everything in it is copied here once. It is only read, never
// changed. This file and the "mongodb" package can go once DB_URI is removed.

// The row in "counters" that says it was done.
const DONE = "mongo_import";

type NewRows = [MySqlTable, Document][];

const withoutIds = (items: Document[] = []) =>
  items.map(({ _id, ...item }) => item);

const bookingRows =
  (table: MySqlTable, bookingType: "apartment" | "car") =>
  ({ payments = [], refunds = [], ...booking }: Document): NewRows => [
    [table, booking],
    ...payments.map((payment: Document) => [
      PaymentsTable,
      {
        ...payment,
        bookingType,
        bookingId: booking._id,
        kind: "payment",
        status: "successful",
        createdAt: payment.at,
      },
    ]),
    ...refunds.map((refund: Document) => [
      PaymentsTable,
      {
        ...refund,
        bookingType,
        bookingId: booking._id,
        kind: "refund",
        status: refund.status === "done" ? "refunded" : "refund_pending",
        method: booking.paymentMethod,
        at: refund.doneAt ?? refund.createdAt,
        staffName: refund.doneBy,
      },
    ]),
  ];

// Each collection of the old database, with its table or the rows it becomes.
const COLLECTIONS = new Map<
  string,
  MySqlTable | ((document: Document) => NewRows)
>(Object.entries({
  accountdeletions: AccountDeletionsTable,
  amenities: AmenitiesTable,
  apartments: (apartment) => [
    [
      ApartmentsTable,
      {
        ...apartment,
        details: withoutIds(apartment.details),
        seasonalPrices: withoutIds(apartment.seasonalPrices),
      },
    ],
  ],
  apptexts: AppTextsTable,
  appvisits: AppVisitsTable,
  areas: AreasTable,
  blocks: BlocksTable,
  bookingrules: BookingRulesTable,
  bookings: bookingRows(BookingsTable, "apartment"),
  campaigns: CampaignsTable,
  carblocks: CarBlocksTable,
  carbookings: bookingRows(CarBookingsTable, "car"),
  cars: CarsTable,
  cartypes: CarTypesTable,
  changerequests: (request) => [
    [ChangeRequestsTable, { ...request, open: request.open || null }],
  ],
  contents: ContentTable,
  drivers: DriversTable,
  favorites: FavoritesTable,
  guests: GuestsTable,
  iddocuments: ({ front, back, ...document }) => [
    [IdDocumentsTable, document],
    ...Object.entries({ front, back })
      .filter(([, data]) => data)
      .map(([side, data]): NewRows[number] => [
        IdPhotosTable,
        { guestId: document.guestId, side, data },
      ]),
  ],
  messagetemplates: MessageTemplatesTable,
  nights: NightsTable,
  notifications: ({ email = {}, ...notification }) => [
    [
      NotificationsTable,
      {
        ...notification,
        emailStatus: email.status,
        emailTo: email.to,
        emailSubject: email.subject,
        emailBody: email.body,
        emailAttempts: email.attempts,
        emailNextAt: email.nextAt,
      },
    ],
  ],
  policyversions: PolicyVersionsTable,
  preferences: ({ onboarding = [] }) =>
    onboarding.map((screen: Document) => [OnboardingTable, screen]),
  reviews: ReviewsTable,
  roles: RolesTable,
  rulechanges: RuleChangesTable,
  schedules: ({ _id, periods = [] }) =>
    periods.map((period: Document) => [
      SchedulesTable,
      { ...period, resourceId: _id },
    ]),
  sessions: SessionsTable,
  signincodes: ({ key, ...code }) => [
    [SignInCodesTable, { ...code, _id: key }],
  ],
  staffs: StaffTable,
}));

// Keeps what the table has a column for. Empty values get the column's default.
const toRow = (table: MySqlTable, document: Document) =>
  Object.fromEntries(
    Object.entries(getTableColumns(table)).flatMap(([name, column]) => {
      const value = document[name];
      if (value == null) return [];
      const isId = value._bsontype === "ObjectId";
      return [
        [name, isId || column.dataType === "string" ? `${value}` : value],
      ];
    }),
  );

type Result = { copied: number; existing: number; failed: number };

const insert = async (table: MySqlTable, document: Document, to: Result) => {
  try {
    await db.insert(table).values(toRow(table, document));
    to.copied += 1;
  } catch (err) {
    // From an earlier try that was interrupted, or changed here since.
    if (isDuplicate(err)) {
      to.existing += 1;
      return;
    }
    to.failed += 1;
    const { code } = (err as { cause?: { code?: string } }).cause ?? {};
    console.error(`MongoDB import: ${document._id} was not copied`, code);
  }
};

const copyCounters = async (old: Db) => {
  for await (const { _id, value } of old.collection("counters").find()) {
    await db
      .insert(CountersTable)
      .values({ _id: String(_id), value })
      .onDuplicateKeyUpdate({
        set: { value: sql`greatest(${CountersTable.value}, ${value})` },
      });
  }
};

const copyImages = async (old: Db, result: Result) => {
  const bucket = new GridFSBucket(old, { bucketName: "images" });
  for await (const { _id, uploadDate } of bucket.find()) {
    const chunks: Buffer[] = [];
    for await (const chunk of bucket.openDownloadStream(_id)) {
      chunks.push(chunk);
    }
    const data = Buffer.concat(chunks);
    await insert(ImagesTable, { _id, data, createdAt: uploadDate }, result);
  }
};

export const importFromMongo = async (uri = process.env.DB_URI) => {
  if (!uri) return;
  const [done] = await db
    .select()
    .from(CountersTable)
    .where(sql`${CountersTable._id} = ${DONE}`);
  if (done) return;

  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 15_000,
    promoteBuffers: true,
  });
  try {
    await client.connect();
    const old = client.db();
    const names = (await old.listCollections().toArray()).map(
      ({ name }) => name,
    );
    const total: Result = { copied: 0, existing: 0, failed: 0 };
    // First, so that new bookings never repeat an old number.
    await copyCounters(old);
    for (const name of names) {
      const target = COLLECTIONS.get(name);
      if (!target) {
        if (!/^(counters|images\.(files|chunks)|system\..*)$/.test(name)) {
          console.warn(`MongoDB import: "${name}" has no table, left out`);
        }
        continue;
      }
      const result: Result = { copied: 0, existing: 0, failed: 0 };
      for await (const document of old.collection(name).find()) {
        const rows: NewRows =
          typeof target === "function"
            ? target(document)
            : [[target, document]];
        for (const [table, row] of rows) await insert(table, row, result);
      }
      console.log(`MongoDB import: ${name}`, JSON.stringify(result));
      for (const key of ["copied", "existing", "failed"] as const) {
        total[key] += result[key];
      }
    }
    await copyImages(old, total);
    await db.insert(CountersTable).values({ _id: DONE, value: 1 });
    console.log("MongoDB import finished:", JSON.stringify(total));
  } finally {
    await client.close();
  }
};
