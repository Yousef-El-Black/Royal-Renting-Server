import app from "./app";
import { config } from "./config";
import { connectDB } from "./utils/connectDB";

connectDB();

app.listen(config.port, () => {
  console.log(`Server is running at http://localhost:${config.port}`);
});

export default app;
