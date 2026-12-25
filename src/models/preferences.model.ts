import { Schema, model } from "mongoose";

const PreferencesSchema: Schema = new Schema(
  {
    onboarding: {
      type: [
        {
          _id: { type: Schema.Types.ObjectId, auto: true },
          lang: { type: String, required: true, trim: true, default: "en" },
          image: String,
          title: String,
          desc: String,
        },
      ],
    },
  },
  { timestamps: true },
);

export default model("Preferences", PreferencesSchema);
