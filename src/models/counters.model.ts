import { Schema, model } from "mongoose";

const CountersSchema = new Schema({
  _id: { type: String, required: true },
  value: { type: Number, default: 0 },
});

const CountersModel = model("Counters", CountersSchema);

export const nextNumber = async (name: string) => {
  const counter = await CountersModel.findOneAndUpdate(
    { _id: name },
    { $inc: { value: 1 } },
    { upsert: true, returnDocument: "after" },
  );
  return 10_000 + counter.value;
};

export default CountersModel;
