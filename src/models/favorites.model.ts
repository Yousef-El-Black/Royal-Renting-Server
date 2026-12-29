import { Schema, model } from "mongoose";

const FavoritesSchema = new Schema(
  {
    guestId: { type: Schema.Types.ObjectId, ref: "Guests", required: true },
    apartmentId: {
      type: Schema.Types.ObjectId,
      ref: "Apartments",
      required: true,
    },
  },
  { timestamps: true },
);

FavoritesSchema.index({ guestId: 1, apartmentId: 1 }, { unique: true });

export default model("Favorites", FavoritesSchema);
