import ApartmentsModel from "../models/apartments.model";
import AreasModel from "../models/areas.model";
import BlocksModel from "../models/blocks.model";
import BookingsModel from "../models/bookings.model";
import { Language } from "./locale";
import { Period } from "./periods";
import { listDays } from "./pricing";

const percent = (part: number, whole: number) =>
  whole ? Math.round((part / whole) * 100) : 0;

// Booked nights of each apartment that is live in the app. Website bookings
// count as booked; nights blocked for another reason can't be sold.
export const occupancy = async ({ from, to }: Period, language: Language) => {
  const [apartments, areas, bookings, blocks] = await Promise.all([
    ApartmentsModel.find({ visible: true }).sort({ sortOrder: 1, _id: 1 }),
    AreasModel.find(),
    BookingsModel.find({
      status: "confirmed",
      checkIn: { $lt: to },
      checkOut: { $gt: from },
    }),
    BlocksModel.find({ from: { $lt: to }, to: { $gt: from } }),
  ]);
  const days = listDays(from, to);
  const inPeriod = (day: string) => from <= day && day < to;
  const list = apartments.map((apartment) => {
    const stays = bookings.filter((b) => b.apartmentId.equals(apartment._id));
    const nights = stays.flatMap((b) =>
      b.nights.filter(({ date }) => inPeriod(date)),
    );
    let website = 0;
    let closed = 0;
    blocks
      .filter((block) => block.apartmentId.equals(apartment._id))
      .forEach((block) => {
        const blocked = listDays(block.from, block.to).filter(inPeriod).length;
        if (block.reason === "website_booking") website += blocked;
        else closed += blocked;
      });
    const booked = nights.length + website;
    const available = days.length - closed;
    return {
      _id: apartment._id,
      title:
        (
          apartment.details.find(({ lang }) => lang === language) ??
          apartment.details[0]
        )?.title ?? "",
      area:
        areas.find(({ _id }) => _id.equals(apartment.areaId))?.name?.[
          language
        ] ?? "",
      booked,
      available,
      occupancy: percent(booked, available),
      // Price of the nights booked in the app.
      value: nights.reduce((sum, { price }) => sum + price, 0),
    };
  });
  const sum = (key: "booked" | "available" | "value") =>
    list.reduce((total, item) => total + item[key], 0);
  return {
    occupancy: percent(sum("booked"), sum("available")),
    booked: sum("booked"),
    available: sum("available"),
    value: sum("value"),
    apartments: list,
  };
};
