import { randomBytes } from "crypto";
import { customType, datetime } from "drizzle-orm/mysql-core";

const PROCESS = randomBytes(5).toString("hex");
let counter = randomBytes(3).readUIntBE(0, 3);

// 24 hexadecimal characters that sort by the time they were made, so ordering
// by "_id" is ordering by age. The app and the dashboard rely on this shape.
export const newId = () => {
  counter = (counter + 1) % 0x1000000;
  const seconds = Math.floor(Date.now() / 1000);
  return (
    seconds.toString(16).padStart(8, "0") +
    PROCESS +
    counter.toString(16).padStart(6, "0")
  );
};

// Text that is compared exactly, upper and lower case included. Ordinary
// columns ignore case, which is what searching needs.
export const exactText = customType<{
  data: string;
  config: { length: number };
  configRequired: true;
}>({
  dataType: ({ length }) =>
    `varchar(${length}) character set utf8mb4 collate utf8mb4_bin`,
});

const ID_TYPE = "char(24) character set ascii collate ascii_bin";

// A reference to another row's id.
export const idColumn = customType<{ data: string }>({
  dataType: () => ID_TYPE,
});

export const primaryId = () =>
  idColumn("id").notNull().primaryKey().$defaultFn(newId);

// MySQL hands over JSON parsed and MariaDB as text, so both are read here.
export const json = <T>() =>
  customType<{ data: T; driverData: string }>({
    dataType: () => "json",
    toDriver: (value) => JSON.stringify(value),
    fromDriver: (value) =>
      typeof value === "string" ? JSON.parse(value) : (value as T),
  })();

export const blob = customType<{ data: Buffer }>({
  dataType: () => "mediumblob",
});

export const moment = () => datetime({ mode: "date", fsp: 3 });

const now = () => new Date();

export const createdAt = () => moment().notNull().$defaultFn(now);
export const timestamps = () => ({
  createdAt: createdAt(),
  updatedAt: moment().notNull().$defaultFn(now).$onUpdateFn(now),
});
