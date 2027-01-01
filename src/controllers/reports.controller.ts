import { and, asc, desc, eq, gt, ne } from "drizzle-orm";
import { Request, Response } from "express";
import { z } from "zod";
import { count, find, findOne, upsert, within } from "../db/queries";
import { exportText, ExportText } from "../config/exportTexts";
import { can } from "../middleware/auth";
import AppVisitsTable, { PLATFORMS } from "../models/appVisits.model";
import BookingsTable from "../models/bookings.model";
import CarBookingsTable, { CANCEL_PENDING } from "../models/carBookings.model";
import ChangeRequestsTable from "../models/changeRequests.model";
import GuestsTable from "../models/guests.model";
import IdDocumentsTable from "../models/idDocuments.model";
import ReviewsTable from "../models/reviews.model";
import { expireUnpaid } from "../utils/bookings";
import { toBookingList } from "../utils/bookingViews";
import { expireUnpaidCars } from "../utils/carBookings";
import { toStaffCarBookings } from "../utils/carViews";
import { ExcelColumn, PdfPage, sendFile, toExcel } from "../utils/files";
import { guestTotals } from "../utils/guestAccounts";
import { HttpError } from "../utils/httpError";
import { Language, pickText, requestLanguage } from "../utils/locale";
import { formatDay } from "../utils/format";
import { occupancy } from "../utils/occupancy";
import {
  Period,
  between,
  monthPeriod,
  periodQuery,
  readPeriod,
} from "../utils/periods";
import { addDays, cairoDay, todayInCairo } from "../utils/pricing";
import { buildReport, revenueByType, soldBookings } from "../utils/reports";
import {
  TRANSACTIONS,
  Transaction,
  findTransactions,
} from "../utils/transactions";

export const recordVisitBody = z.object({
  deviceId: z.string().regex(/^[\w-]{8,64}$/, "Send a random id"),
  platform: z.enum(PLATFORMS),
  // True when the guest opens the page of an apartment or a car.
  viewed: z.boolean().default(false),
});

// Record App Visit Controller (counts phones, not people)
export const recordVisitController = async (req: Request, res: Response) => {
  const { deviceId, platform, viewed } = recordVisitBody.parse(req.body);
  const update = { platform, ...(viewed && { viewed }) };
  await upsert(
    AppVisitsTable,
    { deviceId, day: todayInCairo(), ...update },
    update,
  );
  res.status(204).end();
};

const tasks = async () => {
  const now = new Date();
  const withoutDriver = [
    {
      status: "confirmed" as const,
      service: "with_driver" as const,
      driverId: null,
    },
    gt(CarBookingsTable.dropOffAt, now),
  ];
  const [changes, carCancellations, ids, cars, nextCar, reviews] =
    await Promise.all([
      count(ChangeRequestsTable, { status: "pending" }),
      count(CarBookingsTable, [{ status: "confirmed" }, CANCEL_PENDING]),
      count(IdDocumentsTable, { status: "pending" }),
      count(CarBookingsTable, withoutDriver),
      findOne(CarBookingsTable, withoutDriver, {
        orderBy: [asc(CarBookingsTable.pickUpAt)],
      }),
      count(ReviewsTable, { status: "pending" }),
    ]);
  return {
    changeRequests: changes,
    carCancellations,
    idDocuments: ids,
    carsWithoutDriver: { count: cars, nextPickUpAt: nextCar?.pickUpAt ?? null },
    reviews,
  };
};

const latestBookings = async (req: Request) => {
  const latest = (table: typeof BookingsTable | typeof CarBookingsTable) => ({
    orderBy: [desc(table.createdAt), desc(table._id)],
    limit: 5,
  });
  const [stays, cars] = await Promise.all([
    find(BookingsTable, {}, latest(BookingsTable)),
    find(CarBookingsTable, {}, latest(CarBookingsTable)),
  ]);
  const created = new Map(
    [...stays, ...cars].map((booking) => [booking._id, booking.createdAt]),
  );
  const list = [
    ...(await toBookingList(req, stays, true)).map((booking) => ({
      type: "apartment",
      ...booking,
    })),
    ...(await toStaffCarBookings(req, cars)).map((booking) => ({
      type: "car",
      ...booking,
    })),
  ];
  const time = (booking: { _id: string }) =>
    created.get(booking._id)?.getTime() ?? 0;
  return list.sort((a, b) => time(b) - time(a)).slice(0, 5);
};

// Get Overview Controller (each part needs its own permission)
export const getOverviewController = async (req: Request, res: Response) => {
  await Promise.all([expireUnpaid(), expireUnpaidCars()]);
  const month = monthPeriod();
  const today = todayInCairo();
  const seesMoney = can(req, "payments:view");
  const seesBookings =
    can(req, "bookings:manage") || can(req, "refunds:approve");
  const [sold, use, guests, newGuests, needsAction] = await Promise.all([
    soldBookings(month),
    occupancy(month, requestLanguage(req)),
    count(GuestsTable),
    count(GuestsTable, within(GuestsTable.createdAt, between(month))),
    tasks(),
  ]);
  const lastMonths = [5, 4, 3, 2, 1, 0].map(monthPeriod);
  const revenue = seesMoney
    ? await Promise.all(lastMonths.map(revenueByType))
    : null;
  const list = async (day: { checkIn: string } | { checkOut: string }) =>
    toBookingList(
      req,
      await find(BookingsTable, { status: "confirmed", ...day }),
      true,
    );
  res.json({
    today,
    revenue: revenue && revenue[5],
    monthlyRevenue:
      revenue &&
      revenue.map(({ total }, index) => ({
        month: lastMonths[index].from.slice(0, 7),
        total,
      })),
    bookings: {
      total: sold.stays.length + sold.cars,
      apartments: sold.stays.length,
      cars: sold.cars,
    },
    occupancy: use.occupancy,
    guests: { total: guests, newThisMonth: newGuests },
    needsAction,
    arrivingToday: seesBookings ? await list({ checkIn: today }) : null,
    departingToday: seesBookings ? await list({ checkOut: today }) : null,
    latestBookings: seesBookings ? await latestBookings(req) : null,
  });
};

const fileLanguage = (req: Request): Language =>
  requestLanguage(req) === "ar" ? "ar" : "en";

const readRequest = (req: Request) => {
  const language = requestLanguage(req);
  return { language, periods: readPeriod(periodQuery.parse(req.query)) };
};

// Get Report Controller
export const getReportController = async (req: Request, res: Response) => {
  const { language, periods } = readRequest(req);
  res.json(await buildReport(periods, language));
};

// The files' own words exist in Arabic and English only.
const readFileRequest = (req: Request) => ({
  ...readRequest(req),
  language: fileLanguage(req),
});

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  hour: "2-digit",
  minute: "2-digit",
});
const moment = (at?: Date | null) =>
  at ? `${cairoDay(at)} ${clock.format(at)}` : "";
const lastDay = ({ to }: Period) => addDays(to, -1);
const fileName = (name: string, period: Period) =>
  `royal-rent-${name}-${period.from}-to-${lastDay(period)}`;
const periodText = (period: Period, language: Language) => {
  const day = (value: string) =>
    `${formatDay(value, "en")} ${value.slice(0, 4)}`;
  const arabicDay = (value: string) => value.split("-").reverse().join("/");
  const text = language === "ar" ? arabicDay : day;
  const word = (key: ExportText) => exportText(key, language);
  return `${word("from")} ${text(period.from)} ${word("to").toLowerCase()} ${text(lastDay(period))}`;
};

type BookingRow = {
  number: string;
  type: "apartment" | "car";
  source: string;
  guestName: string;
  guestPhone: string;
  guestEmail: string;
  unit?: string | null;
  from: string;
  to: string;
  length: number;
  total: number;
  amountPaid: number;
  paymentMethod?: string | null;
  status: string;
  createdAt: Date;
};

const bookingRows = async (period: Period, language: Language) => {
  await Promise.all([expireUnpaid(), expireUnpaidCars()]);
  const made = between(period);
  const [stays, cars] = await Promise.all([
    find(BookingsTable, within(BookingsTable.createdAt, made)),
    find(CarBookingsTable, within(CarBookingsTable.createdAt, made)),
  ]);
  const rows: BookingRow[] = [
    ...stays.map((booking) => ({
      ...booking,
      type: "apartment" as const,
      unit: pickText(booking.apartmentTitle, language),
      from: booking.checkIn,
      to: booking.checkOut,
      length: booking.nights.length,
    })),
    ...cars.map((booking) => ({
      ...booking,
      type: "car" as const,
      unit: pickText(booking.carName, language),
      from: moment(booking.pickUpAt),
      to: moment(booking.dropOffAt),
      length: booking.days,
    })),
  ];
  return rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
};

// Export Bookings Controller
export const exportBookingsController = async (req: Request, res: Response) => {
  const { language, periods } = readFileRequest(req);
  const word = (key?: string | null) => exportText(key ?? null, language);
  const columns: ExcelColumn<BookingRow>[] = [
    { title: "booking", value: (row) => row.number },
    { title: "type", value: (row) => word(row.type) },
    { title: "guest", width: 26, value: (row) => row.guestName },
    { title: "phone", value: (row) => row.guestPhone },
    { title: "email", width: 28, value: (row) => row.guestEmail },
    { title: "unit", width: 26, value: (row) => row.unit },
    { title: "from", value: (row) => row.from },
    { title: "to", value: (row) => row.to },
    { title: "nightsOrDays", value: (row) => row.length },
    { title: "totalEgp", value: (row) => row.total },
    { title: "paid", value: (row) => row.amountPaid },
    { title: "method", value: (row) => word(row.paymentMethod) },
    { title: "status", value: (row) => word(row.status) },
    { title: "source", value: (row) => word(row.source) },
    { title: "date", value: (row) => moment(row.createdAt) },
  ];
  const rows = await bookingRows(periods.current, language);
  const file = await toExcel("bookings", rows, columns, language);
  sendFile(res, fileName("bookings", periods.current), "xlsx", file);
};

// Export Payments Controller
export const exportPaymentsController = async (req: Request, res: Response) => {
  const { language, periods } = readFileRequest(req);
  const word = (key: string | null) => exportText(key, language);
  const columns: ExcelColumn<Transaction>[] = [
    { title: "number", value: (row) => row.number },
    { title: "booking", value: (row) => row.bookingNumber },
    { title: "type", value: (row) => word(row.bookingType) },
    { title: "guest", width: 26, value: (row) => row.guestName },
    { title: "unit", width: 26, value: (row) => pickText(row.unit, language) },
    { title: "method", value: (row) => word(row.method) },
    // Refunds are negative, so the column adds up to the net revenue.
    {
      title: "amount",
      value: (row) => (row.kind === "refund" ? -row.amount : row.amount),
    },
    { title: "status", width: 24, value: (row) => word(row.status) },
    { title: "date", value: (row) => moment(row.at) },
    { title: "recordedBy", value: (row) => row.staffName },
  ];
  const rows = await findTransactions(
    and(
      within(TRANSACTIONS.at, between(periods.current)),
      ne(TRANSACTIONS.kind, "awaiting"),
    ),
    { orderBy: [desc(TRANSACTIONS.at), desc(TRANSACTIONS.number)] },
  );
  const file = await toExcel("payments", rows, columns, language);
  sendFile(res, fileName("payments", periods.current), "xlsx", file);
};

// Export Guests Controller (all accounts)
export const exportGuestsController = async (req: Request, res: Response) => {
  const language = fileLanguage(req);
  const [guests, totals] = await Promise.all([
    find(GuestsTable, {}, { orderBy: [desc(GuestsTable._id)] }),
    guestTotals(),
  ]);
  const byId = new Map(totals.map((item) => [item._id, item]));
  type Row = (typeof guests)[number];
  const columns: ExcelColumn<Row>[] = [
    { title: "guest", width: 26, value: (row) => row.fullName },
    { title: "email", width: 28, value: (row) => row.email },
    { title: "phone", value: (row) => row.phone },
    { title: "nationality", value: (row) => row.nationality },
    {
      title: "bookingCount",
      value: (row) => byId.get(row._id)?.bookings ?? 0,
    },
    { title: "paid", value: (row) => byId.get(row._id)?.paid ?? 0 },
    { title: "status", value: (row) => exportText(row.status, language) },
    { title: "joined", value: (row) => cairoDay(row.createdAt) },
  ];
  const file = await toExcel("guests", guests, columns, language);
  sendFile(res, `royal-rent-guests-${todayInCairo()}`, "xlsx", file);
};

const money = (amount: number, language: Language) =>
  language === "ar"
    ? `${amount.toLocaleString("en-US")} جنيه`
    : `EGP ${amount.toLocaleString("en-US")}`;

const occupancyTable = (
  page: PdfPage,
  data: Awaited<ReturnType<typeof occupancy>>,
  language: Language,
) => {
  const word = (key: ExportText) => exportText(key, language);
  return page.table(
    [
      { title: word("apartment_name"), share: 34 },
      { title: word("area"), share: 24 },
      { title: word("bookedNights"), share: 16, number: true },
      { title: word("availableNights"), share: 16, number: true },
      { title: word("occupancy"), share: 14, number: true },
    ],
    [...data.apartments, { ...data, title: word("total"), area: "" }].map(
      (row) => [
        row.title,
        row.area,
        String(row.booked),
        String(row.available),
        `${row.occupancy}%`,
      ],
    ),
  );
};

// Export Occupancy Controller
export const exportOccupancyController = async (
  req: Request,
  res: Response,
) => {
  const {
    language,
    periods: { current },
  } = readFileRequest(req);
  const page = new PdfPage(language).title(
    exportText("occupancy", language),
    periodText(current, language),
  );
  occupancyTable(page, await occupancy(current, language), language);
  sendFile(res, fileName("occupancy", current), "pdf", await page.finish());
};

// Export Full Report Controller
export const exportReportController = async (req: Request, res: Response) => {
  const { language, periods } = readFileRequest(req);
  const word = (key: string | null) => exportText(key, language);
  const egp = (amount: number) => money(amount, language);
  const report = await buildReport(periods, language);
  const page = new PdfPage(language)
    .title(word("report"), periodText(periods.current, language))
    .facts([
      [word("netRevenue"), egp(report.netRevenue)],
      [word("previousPeriod"), egp(report.previousNetRevenue)],
      [word("nightsBooked"), String(report.nightsBooked)],
      [word("averageRate"), egp(report.averageNightlyRate)],
      [word("averageStay"), String(report.averageStay)],
      [word("bookings"), String(report.apartmentBookings + report.carBookings)],
    ])
    .heading(word("funnel"))
    .table(
      [
        { title: "", share: 60 },
        { title: "", share: 20, number: true },
        { title: "", share: 20, number: true },
      ],
      report.funnel.map(({ step, count, percent }) => [
        word(step === "paid" ? "paidStep" : step),
        count.toLocaleString("en-US"),
        percent === null ? "" : `${percent}%`,
      ]),
    )
    .heading(word("bySource"))
    .table(
      [
        { title: word("source"), share: 70 },
        { title: word("amount"), share: 30, number: true },
      ],
      report.revenueBySource.map(({ type, name, amount }) => [
        name ?? word(type),
        amount.toLocaleString("en-US"),
      ]),
    )
    .heading(word("byMethod"))
    .table(
      [
        { title: word("method"), share: 50 },
        { title: word("amount"), share: 30, number: true },
        { title: "", share: 20, number: true },
      ],
      report.paymentMethods.map(({ method, amount, percent }) => [
        word(method) || word("other"),
        amount.toLocaleString("en-US"),
        `${percent}%`,
      ]),
    )
    .heading(word("devices"))
    .table(
      [
        { title: "", share: 80 },
        { title: "", share: 20, number: true },
      ],
      [
        [word("ios"), `${report.devices.ios}%`],
        [word("android"), `${report.devices.android}%`],
      ],
    )
    .heading(word("occupancy"));
  occupancyTable(page, await occupancy(periods.current, language), language);
  sendFile(
    res,
    fileName("report", periods.current),
    "pdf",
    await page.finish(),
  );
};

// Get Receipt Controller (of one payment or refund)
export const getReceiptController = async (req: Request, res: Response) => {
  const number = z
    .string()
    .regex(/^PM-\d+$/)
    .safeParse(req.params.number);
  const [row] = number.success
    ? await findTransactions(eq(TRANSACTIONS.number, number.data), {
        limit: 1,
      })
    : [];
  if (!row) throw new HttpError(404, "Transaction not found");
  const language = fileLanguage(req);
  const word = (key: string | null) => exportText(key, language);
  const page = new PdfPage(language)
    .title(`${word("receipt")} ${row.number}`, moment(row.at))
    .facts([
      [word("amount"), row.amount.toLocaleString("en-US")],
      [word("status"), word(row.status)],
      [word("guest"), row.guestName],
      [word("method"), word(row.method)],
      [word("booking"), row.bookingNumber],
      [word("unit"), pickText(row.unit, language)],
    ]);
  sendFile(res, `royal-rent-${row.number}`, "pdf", await page.finish());
};
