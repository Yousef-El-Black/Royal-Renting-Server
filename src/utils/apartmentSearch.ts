import {
  SQL,
  asc,
  desc,
  eq,
  gte,
  inArray,
  lte,
  notInArray,
  or,
} from "drizzle-orm";
import { db } from "../db";
import {
  contains,
  find,
  jsonContains,
  jsonIncludes,
  matching,
} from "../db/queries";
import ApartmentsTable from "../models/apartments.model";
import AreasTable from "../models/areas.model";
import { getContent } from "./content";
import { SearchQuery } from "./apartmentInput";
import { busyApartments } from "./nights";
import { countNights } from "./pricing";
import { offeredLanguages } from "./languages";

// About 1 km, so neither the map nor the order of results gives the address away.
export const approximate = (coordinate: number) =>
  Math.round(coordinate * 100) / 100;

export const buildFilter = async (query: SearchQuery) => {
  const filter: (SQL | undefined)[] = [];
  const range = (
    column: typeof ApartmentsTable.price | typeof ApartmentsTable.area,
    min?: number,
    max?: number,
  ) => {
    if (min !== undefined) filter.push(gte(column, min));
    if (max !== undefined) filter.push(lte(column, max));
  };
  range(ApartmentsTable.price, query.minPrice, query.maxPrice);
  range(ApartmentsTable.area, query.minArea, query.maxArea);
  if (query.areaId) filter.push(eq(ApartmentsTable.areaId, query.areaId));
  if (query.bedrooms !== undefined) {
    const compare = query.bedrooms >= 4 ? gte : eq;
    filter.push(compare(ApartmentsTable.bedrooms, Math.min(query.bedrooms, 4)));
  }
  if (query.guests !== undefined) {
    filter.push(gte(ApartmentsTable.guestCapacity, query.guests));
  }
  if (query.minRating !== undefined) {
    filter.push(gte(ApartmentsTable.ratingAverage, query.minRating));
  }
  for (const amenityId of query.amenities ?? []) {
    filter.push(jsonIncludes(ApartmentsTable.amenityIds, amenityId));
  }
  if (query.featured) {
    filter.push(eq(ApartmentsTable.featured, query.featured === "true"));
  }
  if (query.checkIn && query.checkOut) {
    filter.push(
      notInArray(
        ApartmentsTable._id,
        await busyApartments(query.checkIn, query.checkOut),
      ),
      eq(ApartmentsTable.bookingsPaused, false),
      lte(ApartmentsTable.minStay, countNights(query.checkIn, query.checkOut)),
    );
  }
  if (query.q) {
    const languages = ["ar", "en", ...(await offeredLanguages())];
    const paths = [...new Set(languages)].map((code) => `$.${code}`);
    const areas = await find(
      AreasTable,
      or(
        jsonContains(AreasTable.name, paths, query.q),
        jsonContains(AreasTable.city, paths, query.q),
      ),
    );
    filter.push(
      or(
        jsonContains(ApartmentsTable.details, ["$[*].title"], query.q),
        inArray(
          ApartmentsTable.areaId,
          areas.map(({ _id }) => _id),
        ),
      ),
    );
  }
  return filter;
};

const SORTS = {
  recommended: [
    asc(ApartmentsTable.sortOrder),
    desc(ApartmentsTable.ratingAverage),
    asc(ApartmentsTable._id),
  ],
  price_asc: [asc(ApartmentsTable.price), asc(ApartmentsTable._id)],
  price_desc: [desc(ApartmentsTable.price), asc(ApartmentsTable._id)],
  rating: [
    desc(ApartmentsTable.ratingAverage),
    desc(ApartmentsTable.ratingCount),
    asc(ApartmentsTable._id),
  ],
};

type Page = { limit?: number; offset?: number };

const findNearest = async (
  filter: (SQL | undefined)[],
  lat: number,
  lng: number,
  { limit = Infinity, offset = 0 }: Page,
) => {
  const squeeze = Math.cos((lat * Math.PI) / 180);
  const positions = await db
    .select({
      id: ApartmentsTable._id,
      latitude: ApartmentsTable.latitude,
      longitude: ApartmentsTable.longitude,
    })
    .from(ApartmentsTable)
    .where(matching(ApartmentsTable, filter));
  const ids = positions
    .map(({ id, latitude, longitude }) => ({
      id,
      distance: Math.hypot(
        approximate(latitude) - lat,
        (approximate(longitude) - lng) * squeeze,
      ),
    }))
    .sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id))
    .slice(offset, offset + limit)
    .map(({ id }) => id);
  const apartments = await find(ApartmentsTable, { _id: ids });
  return apartments.sort((a, b) => ids.indexOf(a._id) - ids.indexOf(b._id));
};

export const findApartments = async (
  filter: (SQL | undefined)[],
  query: SearchQuery,
  page: Page,
) => {
  const sort = query.sort ?? (await getContent("search")).defaultOrder;
  if (sort === "nearest") {
    return findNearest(filter, query.lat!, query.lng!, page);
  }
  return find(ApartmentsTable, filter, { orderBy: SORTS[sort], ...page });
};
