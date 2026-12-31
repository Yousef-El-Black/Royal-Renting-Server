import { Request } from "express";
import AmenitiesModel from "../models/amenities.model";
import { Apartment } from "../models/apartments.model";
import { getRules } from "../models/bookingRules.model";
import AreasModel from "../models/areas.model";
import { approximate } from "./apartmentSearch";
import { imageUrl } from "./images";
import { pickDetail, pickText, requestLanguage } from "./locale";

const photosWithUrls = (req: Request, apartment: Apartment) =>
  apartment.photos.map(({ imageId, room, caption }) => ({
    imageId,
    url: imageUrl(req, imageId),
    room,
    caption,
  }));

// What guests see: never the address, exact position or Wi-Fi details.
export const toGuestView = async (req: Request, apartments: Apartment[]) => {
  const lang = requestLanguage(req);
  const [rules, areas, amenities] = await Promise.all([
    getRules(),
    AreasModel.find({ _id: { $in: apartments.map((a) => a.areaId) } }),
    AmenitiesModel.find({
      _id: { $in: apartments.flatMap((a) => a.amenityIds) },
      visible: true,
    }).sort({ sortOrder: 1, _id: 1 }),
  ]);
  const areaById = new Map(areas.map((area) => [area.id, area]));

  return apartments.map((apartment) => {
    const area = areaById.get(String(apartment.areaId));
    const text = pickDetail(apartment.details, lang);
    const amenityIds = new Set(apartment.amenityIds.map(String));
    return {
      _id: apartment._id,
      title: text?.title ?? "",
      about: text?.about ?? "",
      rules: text?.rules ?? [],
      details: apartment.details.map(({ lang, title, about, rules }) => ({
        lang,
        title,
        about,
        rules,
      })),
      location: area
        ? {
            areaId: area._id,
            name: pickText(area.name, lang),
            city: pickText(area.city, lang),
          }
        : null,
      latitude: approximate(apartment.latitude),
      longitude: approximate(apartment.longitude),
      area: apartment.area,
      guestCapacity: apartment.guestCapacity,
      baths: apartment.baths,
      bedrooms: apartment.bedrooms,
      price: apartment.price,
      weekendPrice: apartment.weekendPrice ?? null,
      weekendNights: apartment.weekendNights,
      minStay: apartment.minStay,
      photos: photosWithUrls(req, apartment).map((photo) => ({
        ...photo,
        caption: pickText(photo.caption, lang),
      })),
      amenities: amenities
        .filter((amenity) => amenityIds.has(amenity.id))
        .map((amenity) => ({
          _id: amenity._id,
          name: pickText(amenity.name, lang),
          icon: amenity.icon,
        })),
      rating: {
        average: apartment.ratingAverage,
        count: apartment.ratingCount,
      },
      checkInTime: apartment.checkInGuide?.checkInTime ?? rules.checkInTime,
      checkOutTime: apartment.checkInGuide?.checkOutTime ?? rules.checkOutTime,
      featured: apartment.featured,
      guestFavourite: apartment.guestFavourite,
      bookingsPaused: apartment.bookingsPaused,
    };
  });
};

export const toStaffView = (req: Request, apartment: Apartment) => ({
  ...apartment.toObject(),
  photos: photosWithUrls(req, apartment),
  draft: apartment.draft
    ? { savedBy: apartment.draft.savedBy, savedAt: apartment.draft.savedAt }
    : null,
});
