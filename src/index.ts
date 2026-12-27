import app from "./app";
import { config } from "./config";
import { connectDB } from "./utils/connectDB";
import { startNotifications } from "./utils/dueNotifications";

connectDB();

startNotifications();

app.listen(config.port, () => {
  console.log(`Server is running at http://localhost:${config.port}`);
});

export default app;
