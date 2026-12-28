import { Apartment } from "../models/apartments.model";
import { BookingRules } from "../models/bookingRules.model";
import { HttpError } from "./httpError";
import { addDays, countNights, todayInCairo } from "./pricing";

type Stay = { checkIn: string; checkOut: string; guests: number };

export const checkGuests = (apartment: Apartment, guests: number) => {
  if (guests > apartment.guestCapacity) {
    throw new HttpError(400, "Too many guests for this apartment", {
      guestCapacity: apartment.guestCapacity,
    });
  }
};

// Staff may book paused apartments and stays outside the length limits.
export const checkStay = (
  apartment: Apartment,
  rules: BookingRules,
  { checkIn, checkOut, guests }: Stay,
  { byStaff = false, started = false } = {},
) => {
  const nights = countNights(checkIn, checkOut);
  const today = todayInCairo();
  if (nights < 1) {
    throw new HttpError(400, "Check-out must be after check-in");
  }
  if (nights > 400) throw new HttpError(400, "The stay is too long");
  if (!started && checkIn < today) {
    throw new HttpError(400, "Check-in is in the past");
  }
  checkGuests(apartment, guests);
  if (byStaff) return;
  if (apartment.bookingsPaused) {
    throw new HttpError(409, "This apartment isn't taking bookings right now");
  }
  if (checkIn > addDays(today, rules.maxDaysAhead)) {
    throw new HttpError(400, "Check-in is too far ahead");
  }
  const minStay = Math.max(rules.minStay, apartment.minStay);
  if (nights < minStay) {
    throw new HttpError(400, "The stay is shorter than the minimum", {
      minStay,
    });
  }
  if (nights > rules.maxStay) {
    throw new HttpError(400, "The stay is longer than the maximum", {
      maxStay: rules.maxStay,
    });
  }
};
