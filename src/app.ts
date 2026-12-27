import cors from "cors";
import express from "express";
import helmet from "helmet";
import mainRouter from "./api";
import { config } from "./config";
import { errorHandler, notFound } from "./middleware/errors";

const app = express();

// The hosting proxy reports the real client IP.
app.set("trust proxy", config.trustProxyHops);

app.use(helmet());

app.use(cors());

app.use(express.json());

app.use("/api", mainRouter);

app.get("/", (_req, res) => {
  res.send("Hello, World!");
});

app.use(notFound);

app.use(errorHandler);

export default app;
