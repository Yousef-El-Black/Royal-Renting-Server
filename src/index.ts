import express from "express";
import { connectDB } from "./utils/connectDB";
import mainRouter from "./api";
import cors from "cors";

const app = express();
const port = process.env.PORT || 3000;

app.use(cors());

app.use(express.json());

connectDB();

app.use("/api", mainRouter);

app.get("/", (_req, res) => {
  res.send("Hello, World!");
});

app.listen(port, () => {
  console.log(`Server is running at http://localhost:${port}`);
});
