import { eq } from "drizzle-orm";
import {
  boolean,
  index,
  int,
  mysqlTable,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";
import { idColumn, json, moment } from "../db/columns";
import { jsonText } from "../db/queries";
import { LocalText } from "../utils/locale";
import { bookingFields } from "./bookings.model";

export const CAR_SERVICES = ["with_driver", "self_drive"] as const;
export const PLACE_TYPES = ["apartment", "airport", "address"] as const;

type Place = { type: (typeof PLACE_TYPES)[number]; text: LocalText };

// A guest's request to cancel a paid booking.
type CancelRequest = {
  status: "pending" | "approved" | "declined";
  reason?: string;
  // The terms at the moment the guest asked.
  fee: number;
  requestedAt: string;
  declineReason?: string;
  decidedBy?: string;
  decidedAt?: string;
};

const CarBookingsTable = mysqlTable(
  "car_bookings",
  {
    ...bookingFields(),
    carId: idColumn().notNull(),
    // Copied, so an old booking still reads well if the car changes.
    carName: json<LocalText>(),
    service: varchar({ length: 20, enum: CAR_SERVICES }).notNull(),
    // The apartment booking whose address the car goes to.
    apartmentBookingId: idColumn(),

    pickUpAt: moment().notNull(),
    dropOffAt: moment().notNull(),
    from: json<Place>(),
    to: json<Place>(),

    days: int().notNull(),
    dayPrice: int().notNull(),
    airportFee: int().notNull(),
    cancelRequest: json<CancelRequest>(),

    driverId: idColumn(),
    plate: varchar({ length: 20 }).notNull().default(""),
    // When off, the guest sees the driver only after staff send the details.
    sendDetailsAutomatically: boolean().notNull().default(true),
    detailsSentAt: moment(),
  },
  (table) => [
    uniqueIndex("car_bookings_number").on(table.number),
    index("car_bookings_guest").on(table.guestId),
    index("car_bookings_car").on(table.carId),
    index("car_bookings_driver").on(table.driverId),
    index("car_bookings_status").on(table.status, table.pickUpAt),
  ],
);

// The guest asked to cancel, and nobody answered yet.
export const CANCEL_PENDING = eq(
  jsonText(CarBookingsTable.cancelRequest, "$.status"),
  "pending",
);

export type CarBooking = typeof CarBookingsTable.$inferSelect;

export default CarBookingsTable;
