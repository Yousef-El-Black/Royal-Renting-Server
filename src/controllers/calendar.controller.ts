import { Request, Response } from "express";
import { gt, lt } from "drizzle-orm";
import { z } from "zod";
import { newId } from "../db/columns";
import { create, exists, find, remove } from "../db/queries";
import ApartmentsTable from "../models/apartments.model";
import AreasTable from "../models/areas.model";
import BlocksTable, { BLOCK_REASONS } from "../models/blocks.model";
import BookingsTable from "../models/bookings.model";
import ChangeRequestsTable from "../models/changeRequests.model";
import { day } from "../utils/apartmentInput";
import { expireUnpaid } from "../utils/bookings";
import { HttpError } from "../utils/httpError";
import { imageUrl } from "../utils/images";
import { pickDetail, pickText, requestLanguage } from "../utils/locale";
import { finishKeeping, releaseNights, takeNights } from "../utils/nights";
import { objectId } from "../utils/objectId";
import { countNights, listDays } from "../utils/pricing";

type Entry = {
  type: "booking" | "change" | "block";
  _id: unknown;
  // The apartment is free again on "to", like a check-out date.
  from: string;
  to: string;
  status: string;
  label: string;
  bookingId?: unknown;
};

export const getCalendarQuery = z.object({ from: day, to: day });

// Get Calendar Controller
export const getCalendarController = async (req: Request, res: Response) => {
  const { from, to } = getCalendarQuery.parse(req.query);
  if (countNights(from, to) < 1 || countNights(from, to) > 100) {
    throw new HttpError(400, "Choose a period of 1 to 100 days");
  }
  await expireUnpaid();
  const lang = requestLanguage(req);
  const [apartments, areas, bookings, blocks] = await Promise.all([
    find(
      ApartmentsTable,
      {},
      { orderBy: [ApartmentsTable.sortOrder, ApartmentsTable._id] },
    ),
    find(AreasTable),
    find(BookingsTable, [
      { status: ["awaiting_payment", "confirmed"] },
      lt(BookingsTable.checkIn, to),
      gt(BookingsTable.checkOut, from),
    ]),
    find(BlocksTable, [lt(BlocksTable.from, to), gt(BlocksTable.to, from)]),
  ]);
  const changes = await find(ChangeRequestsTable, { open: true });
  const changedBookings = await find(BookingsTable, {
    _id: changes.map((change) => change.bookingId),
  });
  const areaNames = new Map(areas.map((a) => [a._id, pickText(a.name, lang)]));
  const entries = new Map<string, Entry[]>();
  const add = (apartmentId: string, entry: Entry) =>
    entries.set(apartmentId, [...(entries.get(apartmentId) ?? []), entry]);

  const cancelling = new Set(
    changes.filter((c) => c.type === "cancel").map((c) => c.bookingId),
  );
  bookings.forEach((booking) =>
    add(booking.apartmentId, {
      type: "booking",
      _id: booking._id,
      from: booking.checkIn,
      to: booking.checkOut,
      status: cancelling.has(booking._id) ? "cancelling" : booking.status,
      label: booking.guestName,
    }),
  );
  changes.forEach((change) => {
    const booking = changedBookings.find((b) => b._id === change.bookingId);
    if (!booking || !change.checkIn || !change.checkOut) return;
    const start = change.type === "extend" ? booking.checkOut : change.checkIn;
    if (start >= to || change.checkOut <= from) return;
    add(booking.apartmentId, {
      type: "change",
      _id: change._id,
      bookingId: booking._id,
      from: start,
      to: change.checkOut,
      status: change.status,
      label: booking.guestName,
    });
  });
  blocks.forEach((block) =>
    add(block.apartmentId, {
      type: "block",
      _id: block._id,
      from: block.from,
      to: block.to,
      status: block.reason,
      label: block.note ?? "",
    }),
  );

  res.json({
    from,
    to,
    apartments: apartments.map((apartment) => ({
      _id: apartment._id,
      title: pickDetail(apartment.details, lang)?.title,
      areaName: areaNames.get(apartment.areaId ?? "") ?? null,
      cover: apartment.photos[0]
        ? imageUrl(req, apartment.photos[0].imageId)
        : null,
      entries: (entries.get(apartment._id) ?? []).sort((a, b) =>
        a.from.localeCompare(b.from),
      ),
    })),
  });
};

export const createBlockBody = z.object({
  apartmentId: objectId,
  from: day,
  to: day,
  reason: z.enum(BLOCK_REASONS),
  note: z.string().trim().max(500).default(""),
});

// Block Dates Controller (maintenance, or a booking made on the website)
export const createBlockController = async (req: Request, res: Response) => {
  const input = createBlockBody.parse(req.body);
  const count = countNights(input.from, input.to);
  if (count < 1 || count > 400) {
    throw new HttpError(400, "Choose a period of 1 to 400 days");
  }
  if (!(await exists(ApartmentsTable, { _id: input.apartmentId }))) {
    throw new HttpError(404, "Apartment not found");
  }
  const _id = newId();
  await takeNights(input.apartmentId, listDays(input.from, input.to), _id);
  const block = await create(BlocksTable, {
    _id,
    ...input,
    createdBy: req.staff!.name,
  });
  await finishKeeping(_id);
  res.status(201).json(block);
};

// Remove Block Controller
export const deleteBlockController = async (req: Request, res: Response) => {
  const id = objectId.safeParse(req.params.id);
  if (!id.success || !(await remove(BlocksTable, { _id: id.data }))) {
    throw new HttpError(404, "Blocked period not found");
  }
  await releaseNights(id.data);
  res.json({ message: "The dates are free again" });
};
