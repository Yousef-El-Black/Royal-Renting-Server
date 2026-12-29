import { QueryFilter } from "mongoose";
import ApartmentsModel, { Apartment } from "../models/apartments.model";
import AreasModel from "../models/areas.model";
import { getContent } from "./content";
import { SearchQuery } from "./apartmentInput";
import { busyApartments } from "./nights";
import { countNights } from "./pricing";
import { offeredLanguages } from "./languages";

const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// About 1 km, so neither the map nor the order of results gives the address away.
export const approximate = (coordinate: number) =>
  Math.round(coordinate * 100) / 100;

export const buildFilter = async (query: SearchQuery) => {
  const filter: QueryFilter<Apartment> = {};
  const range = (min?: number, max?: number) => ({
    ...(min !== undefined && { $gte: min }),
    ...(max !== undefined && { $lte: max }),
  });
  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    filter.price = range(query.minPrice, query.maxPrice);
  }
  if (query.minArea !== undefined || query.maxArea !== undefined) {
    filter.area = range(query.minArea, query.maxArea);
  }
  if (query.areaId) filter.areaId = query.areaId;
  if (query.bedrooms !== undefined) {
    filter.bedrooms = query.bedrooms >= 4 ? { $gte: 4 } : query.bedrooms;
  }
  if (query.guests !== undefined) {
    filter.guestCapacity = { $gte: query.guests };
  }
  if (query.minRating !== undefined) {
    filter.ratingAverage = { $gte: query.minRating };
  }
  if (query.amenities) filter.amenityIds = { $all: query.amenities };
  if (query.featured) {
    filter.featured = query.featured === "true" ? true : { $ne: true };
  }
  if (query.checkIn && query.checkOut) {
    filter._id = { $nin: await busyApartments(query.checkIn, query.checkOut) };
    filter.bookingsPaused = { $ne: true };
    // "Not greater than" also keeps apartments saved without a minimum stay.
    filter.minStay = {
      $not: { $gt: countNights(query.checkIn, query.checkOut) },
    };
  }
  if (query.q) {
    const text = { $regex: escapeRegex(query.q), $options: "i" };
    const areas = await AreasModel.find({
      $or: ["ar", "en", ...(await offeredLanguages())].flatMap((code) => [
        { [`name.${code}`]: text },
        { [`city.${code}`]: text },
      ]),
    }).distinct("_id");
    filter.$or = [{ "details.title": text }, { areaId: { $in: areas } }];
  }
  return filter;
};

const SORTS = {
  recommended: { sortOrder: 1, ratingAverage: -1, _id: 1 },
  price_asc: { price: 1, _id: 1 },
  price_desc: { price: -1, _id: 1 },
  rating: { ratingAverage: -1, ratingCount: -1, _id: 1 },
} as const;

const findNearest = async (
  filter: QueryFilter<Apartment>,
  lat: number,
  lng: number,
  skip: number,
  limit: number,
) => {
  const squeeze = Math.cos((lat * Math.PI) / 180);
  const positions = await ApartmentsModel.find(filter)
    .select("latitude longitude")
    .lean();
  const ids = positions
    .map((position) => ({
      id: position._id,
      distance: Math.hypot(
        approximate(position.latitude) - lat,
        (approximate(position.longitude) - lng) * squeeze,
      ),
    }))
    .sort(
      (a, b) =>
        a.distance - b.distance || String(a.id).localeCompare(String(b.id)),
    )
    .slice(skip, skip + limit)
    .map(({ id }) => String(id));
  const apartments = await ApartmentsModel.find({ _id: { $in: ids } });
  return apartments.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
};

export const findApartments = async (
  filter: QueryFilter<Apartment>,
  query: SearchQuery,
  limit: number,
) => {
  const skip = ((query.page ?? 1) - 1) * limit;
  const sort = query.sort ?? (await getContent("search")).defaultOrder;
  if (sort === "nearest") {
    return findNearest(filter, query.lat!, query.lng!, skip, limit);
  }
  return ApartmentsModel.find(filter).sort(SORTS[sort]).skip(skip).limit(limit);
};
