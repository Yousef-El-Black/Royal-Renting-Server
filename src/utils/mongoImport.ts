import { MongoClient } from "mongodb";
import { count } from "../db/queries";
import OnboardingTable from "../models/preferences.model";

// Deletes the old MongoDB database, which MySQL replaced. It runs once and is
// removed right after. It stops if it finds anything that isn't in MySQL.
export const deleteMongo = async (uri = process.env.DB_URI) => {
  if (!uri) return;
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 15_000 });
  try {
    await client.connect();
    const old = client.db();
    const names = (await old.listCollections().toArray())
      .map(({ name }) => name)
      .filter((name) => !name.startsWith("system."));

    for (const name of names) {
      const total = await old.collection(name).countDocuments();
      if (!total || name === "counters") continue;
      if (name !== "preferences") {
        console.error(`MongoDB kept: "${name}" has ${total} documents`);
        return;
      }
      for await (const { onboarding = [] } of old.collection(name).find()) {
        const ids = onboarding.map(({ _id }: { _id: unknown }) => String(_id));
        const copied = ids.length
          ? await count(OnboardingTable, { _id: ids })
          : 0;
        if (copied !== ids.length) {
          console.error(`MongoDB kept: ${copied} of ${ids.length} were copied`);
          return;
        }
      }
    }

    // A database without collections no longer exists.
    for (const name of names) await old.dropCollection(name);
    const left = await old.listCollections().toArray();
    console.log(
      `MongoDB deleted: "${old.databaseName}", ${names.length} collections, ${left.length} left`,
    );
    const { databases } = await client.db().admin().listDatabases({
      nameOnly: true,
    });
    console.log(
      "MongoDB databases that remain:",
      databases.map(({ name }) => name).join(", ") || "none",
    );
  } finally {
    await client.close();
  }
};
