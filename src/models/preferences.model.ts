import { Schema, model } from "mongoose";

const PreferencesSchema: Schema = new Schema(
  {
    onboarding: {
      type: [
        {
          _id: { type: Schema.Types.ObjectId, auto: true },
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
