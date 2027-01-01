import { Request, Response } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import AmenitiesModel from "../models/amenities.model";
import ApartmentsModel, { Apartment } from "../models/apartments.model";
import BlocksModel from "../models/blocks.model";
import BookingsModel from "../models/bookings.model";
import { getRules } from "../models/bookingRules.model";
import FavoritesModel from "../models/favorites.model";
import NightsModel from "../models/nights.model";
import AreasModel from "../models/areas.model";
import {
  ApartmentInput,
  createApartmentBody,
  day,
  searchQuery,
  updateApartmentBody,
} from "../utils/apartmentInput";
import { buildFilter, findApartments } from "../utils/apartmentSearch";
import { toGuestView, toStaffView } from "../utils/apartmentViews";
import { HttpError } from "../utils/httpError";
import { deleteUnusedImages, imageExists } from "../utils/images";
import { objectId } from "../utils/objectId";
import { takenNights } from "../utils/nights";
import { countNights, priceStay, todayInCairo } from "../utils/pricing";
import { checkStay } from "../utils/stayRules";
import { headerLanguage } from "../utils/locale";

const PAGE_SIZE = 10;

const VISIBLE = { visible: { $ne: false } };

const findApartment = async (id: unknown, filter = {}) => {
  const parsed = objectId.safeParse(id);
  const apartment = parsed.success
    ? await ApartmentsModel.findOne({ _id: parsed.data, ...filter })
    : null;
  if (!apartment) throw new HttpError(404, "Apartment not found");
  return apartment;
};

const checkReferences = async (input: ApartmentInput) => {
  if (input.areaId && !(await AreasModel.exists({ _id: input.areaId }))) {
    throw new HttpError(400, "This area doesn't exist");
  }
  const amenityIds = [...new Set(input.amenityIds?.map(String))];
  if (
    amenityIds.length !==
    (await AmenitiesModel.countDocuments({ _id: { $in: amenityIds } }))
  ) {
    throw new HttpError(400, "One of the amenities doesn't exist");
  }
  for (const { imageId } of input.photos ?? []) {
    if (!(await imageExists(imageId))) {
      throw new HttpError(400, "Upload the photo before adding it");
    }
  }
};

// Changes only the languages and fields that were sent.
const applyInput = (
  apartment: Apartment,
  input: ApartmentInput,
  locale: string,
) => {
  const { details, checkInGuide, ...fields } = input;
  apartment.set(fields);
  if (checkInGuide) {
    Object.entries(checkInGuide).forEach(([key, value]) =>
      apartment.set(`checkInGuide.${key}`, value),
    );
  }
  if (!details) return;
  // The header decides the language of a single object, and "lang" that of a list.
  const items = Array.isArray(details)
    ? details
    : [{ ...details, lang: locale }];
  items.forEach((item) => {
    const lang = item.lang ?? locale;
    const existing = apartment.details.find((saved) => saved.lang === lang);
    if (existing) {
      existing.set({ ...item, lang });
      return;
    }
    // The address is the same place in every language, so one is enough.
    const address = item.address ?? apartment.details[0]?.address;
    if (!address) throw new HttpError(400, "The address is required");
    apartment.details.push({ ...item, lang, address });
  });
};

const photoIds = (apartment: Apartment) =>
  apartment.photos.map((photo) => photo.imageId as Types.ObjectId);

const draftInput = (apartment: Apartment) =>
  (apartment.draft?.changes ?? {}) as ApartmentInput;

const draftPhotoIds = (apartment: Apartment) =>
  (draftInput(apartment).photos ?? []).map(({ imageId }) => imageId);

// The apartment as it would be after publishing. It is never saved.
const withChanges = (
  apartment: Apartment,
  input: ApartmentInput,
  locale: string,
): Apartment => {
  const copy = ApartmentsModel.hydrate(apartment.toObject());
  applyInput(copy, input, locale);
  return copy;
};

// Ignores the order of the fields, empty ones, and the database's own ids.
const comparable = (value: unknown) =>
  JSON.stringify(value ?? null, (_key, item) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(
          Object.entries(item)
            .filter(([name, inner]) => name !== "_id" && inner != null)
            .sort(([a], [b]) => a.localeCompare(b)),
        )
      : item,
  );

// Create an Apartment Controller
export const createApartmentController = async (
  req: Request,
  res: Response,
) => {
  const input = createApartmentBody.parse(req.body);
  await checkReferences(input);
  const apartment = new ApartmentsModel({
    // New apartments go last in the app until staff reorder them.
    sortOrder: await ApartmentsModel.countDocuments(),
  });
  applyInput(apartment, input, headerLanguage(req));
  await apartment.save();
  res.status(201).json({
    message: "Apartment created successfully",
    apartment: toStaffView(req, apartment),
  });
};

// Get All Apartments Controller (also answers /filter)
export const getAllApartmentsController = async (
  req: Request,
  res: Response,
) => {
  const query = searchQuery.parse(req.query);
  const filter = { ...(await buildFilter(query)), ...VISIBLE };
  const apartments = await findApartments(
    filter,
    { ...query, page: 1 },
    Number.MAX_SAFE_INTEGER,
  );
  res.json(await toGuestView(req, apartments));
};

// Get 10 Apartments Controller by Page Number
export const getApartmentsByPageController = async (
  req: Request,
  res: Response,
) => {
  const parsedPage = Number(req.query.page);
  const page = Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;
  const apartments = await findApartments(VISIBLE, { page }, PAGE_SIZE);
  res.json(await toGuestView(req, apartments));
};

// Search Apartments Controller (filters, order and total for the app)
export const searchApartmentsController = async (
  req: Request,
  res: Response,
) => {
  const query = searchQuery.parse(req.query);
  const limit = query.limit ?? PAGE_SIZE;
  const filter = { ...(await buildFilter(query)), ...VISIBLE };
  const [apartments, total] = await Promise.all([
    findApartments(filter, query, limit),
    ApartmentsModel.countDocuments(filter),
  ]);
  res.json({
    total,
    page: query.page ?? 1,
    pages: Math.ceil(total / limit),
    apartments: await toGuestView(req, apartments),
  });
};

// Get Apartment By ID Controller
export const getApartmentByIdController = async (
  req: Request,
  res: Response,
) => {
  const apartment = await findApartment(req.params.id, VISIBLE);
  const [view] = await toGuestView(req, [apartment]);
  res.json(view);
};

export const quoteApartmentQuery = z.object({
  checkIn: day,
  checkOut: day,
  guests: z.coerce.number().int().min(1).default(1),
});

// Price a Stay Controller
export const quoteApartmentController = async (req: Request, res: Response) => {
  const { checkIn, checkOut, guests } = quoteApartmentQuery.parse(req.query);
  const apartment = await findApartment(req.params.id, VISIBLE);
  const rules = await getRules();
  checkStay(apartment, rules, { checkIn, checkOut, guests });
  const taken = await takenNights([apartment._id], checkIn, checkOut);
  if (taken.length) {
    throw new HttpError(409, "The apartment isn't free on these dates");
  }
  const stay = priceStay(apartment, checkIn, checkOut);
  res.json({
    checkIn,
    checkOut,
    guests,
    nightCount: stay.nights.length,
    nights: stay.nights,
    subtotal: stay.total,
    serviceFee: rules.serviceFee,
    total: stay.total + rules.serviceFee,
    currency: "EGP",
  });
};

export const getAvailabilityQuery = z.object({ from: day, to: day });

// Get Taken Nights Controller (for the app's date picker)
export const getAvailabilityController = async (
  req: Request,
  res: Response,
) => {
  const { from, to } = getAvailabilityQuery.parse(req.query);
  if (countNights(from, to) < 1 || countNights(from, to) > 400) {
    throw new HttpError(400, "Choose a period of 1 to 400 days");
  }
  const apartment = await findApartment(req.params.id, VISIBLE);
  const taken = await takenNights([apartment._id], from, to);
  res.json({
    from,
    to,
    bookingsPaused: apartment.bookingsPaused,
    takenNights: taken.map(({ night }) => night),
  });
};

export const manageApartmentsQuery = z.object({
  status: z.enum(["all", "live", "hidden"]).default("all"),
});

// Get Apartments for the Dashboard Controller
export const manageApartmentsController = async (
  req: Request,
  res: Response,
) => {
  const query = searchQuery.parse(req.query);
  const { status } = manageApartmentsQuery.parse(req.query);
  const limit = query.limit ?? PAGE_SIZE;
  const filter = await buildFilter(query);
  const hidden = { visible: false };
  const shown =
    status === "all"
      ? filter
      : { ...filter, ...(status === "live" ? VISIBLE : hidden) };
  const [apartments, total, all, hiddenCount] = await Promise.all([
    findApartments(shown, query, limit),
    ApartmentsModel.countDocuments(shown),
    ApartmentsModel.countDocuments(),
    ApartmentsModel.countDocuments(hidden),
  ]);
  res.json({
    counts: { all, live: all - hiddenCount, hidden: hiddenCount },
    total,
    page: query.page ?? 1,
    pages: Math.ceil(total / limit),
    apartments: apartments.map((apartment) => toStaffView(req, apartment)),
  });
};

// Get One Apartment for the Dashboard Controller
export const manageApartmentController = async (
  req: Request,
  res: Response,
) => {
  const apartment = await findApartment(req.params.id);
  const view = toStaffView(req, apartment);
  if (!view.draft) {
    res.json(view);
    return;
  }
  const edited = withChanges(
    apartment,
    draftInput(apartment),
    headerLanguage(req),
  );
  res.json({
    ...view,
    draft: { ...view.draft, apartment: toStaffView(req, edited) },
  });
};

export const orderApartmentsBody = z.object({ ids: z.array(objectId).min(1) });

// Order Apartments in the App Controller
export const orderApartmentsController = async (
  req: Request,
  res: Response,
) => {
  const { ids } = orderApartmentsBody.parse(req.body);
  await ApartmentsModel.bulkWrite(
    ids.map((_id, sortOrder) => ({
      updateOne: { filter: { _id }, update: { $set: { sortOrder } } },
    })),
  );
  res.json({ message: "Order saved" });
};

// Update Apartment Controller
export const updateApartmentController = async (
  req: Request,
  res: Response,
) => {
  const input = updateApartmentBody.parse(req.body);
  const apartment = await findApartment(req.params.id);
  await checkReferences(input);
  const oldPhotos = photoIds(apartment);
  applyInput(apartment, input, headerLanguage(req));
  await apartment.save();
  const kept = new Set(photoIds(apartment).map(String));
  await deleteUnusedImages(oldPhotos.filter((id) => !kept.has(String(id))));
  res.json({
    message: "Apartment updated successfully",
    apartment: toStaffView(req, apartment),
  });
};

// Save Apartment Draft Controller
export const saveApartmentDraftController = async (
  req: Request,
  res: Response,
) => {
  const input = updateApartmentBody.parse(req.body);
  const apartment = await findApartment(req.params.id);
  await checkReferences(input);
  const oldPhotos = draftPhotoIds(apartment);
  const edited = withChanges(apartment, input, headerLanguage(req));
  // Unchanged fields stay out, so publishing doesn't undo what others change
  // in the meantime, such as hiding the apartment from the list.
  const changes: Record<string, unknown> = {};
  for (const key of Object.keys(input) as (keyof ApartmentInput)[]) {
    if (comparable(edited.get(key)) === comparable(apartment.get(key))) {
      continue;
    }
    // Saved with its languages, as the header can differ when publishing.
    changes[key] =
      key === "details" ? edited.toObject().details : input[key];
  }
  apartment.draft = Object.keys(changes).length
    ? { changes, savedBy: req.staff!.name, savedAt: new Date() }
    : undefined;
  await apartment.save({ timestamps: false });
  await deleteUnusedImages(oldPhotos);
  res.json({
    message: "Draft saved",
    draft: toStaffView(req, apartment).draft,
  });
};

// Publish Apartment Draft Controller
export const publishApartmentDraftController = async (
  req: Request,
  res: Response,
) => {
  const apartment = await findApartment(req.params.id);
  if (!apartment.draft) throw new HttpError(404, "There is no draft to publish");
  const input = draftInput(apartment);
  // An amenity or area can be deleted after the draft was saved.
  await checkReferences(input);
  const oldPhotos = photoIds(apartment);
  applyInput(apartment, input, headerLanguage(req));
  apartment.draft = undefined;
  await apartment.save();
  await deleteUnusedImages(oldPhotos);
  res.json({
    message: "Apartment updated successfully",
    apartment: toStaffView(req, apartment),
  });
};

// Discard Apartment Draft Controller
export const discardApartmentDraftController = async (
  req: Request,
  res: Response,
) => {
  const apartment = await findApartment(req.params.id);
  const oldPhotos = draftPhotoIds(apartment);
  apartment.draft = undefined;
  await apartment.save({ timestamps: false });
  await deleteUnusedImages(oldPhotos);
  res.json({ message: "Draft discarded" });
};

// Delete Apartment Controller
export const deleteApartmentController = async (
  req: Request,
  res: Response,
) => {
  const apartment = await findApartment(req.params.id);
  const busy = await BookingsModel.exists({
    apartmentId: apartment._id,
    status: { $in: ["awaiting_payment", "confirmed"] },
    checkOut: { $gte: todayInCairo() },
  });
  if (busy) {
    throw new HttpError(
      409,
      "This apartment has upcoming bookings. Hide it or pause bookings instead",
    );
  }
  await apartment.deleteOne();
  await FavoritesModel.deleteMany({ apartmentId: apartment._id });
  await BlocksModel.deleteMany({ apartmentId: apartment._id });
  await NightsModel.deleteMany({ apartmentId: apartment._id });
  await deleteUnusedImages([
    ...photoIds(apartment),
    ...draftPhotoIds(apartment),
  ]);
  res.json({ message: "Apartment deleted successfully" });
};
