import app from "./app";
import { config, warnAboutSettings } from "./config";
import { connectDB } from "./utils/connectDB";
import { inviteFirstAdmin } from "./utils/firstAdmin";
import { startNotifications } from "./utils/dueNotifications";

warnAboutSettings();

connectDB().then(inviteFirstAdmin);

startNotifications();

app.listen(config.port, (err) => {
  // Express hands over errors such as a port in use instead of throwing them.
  if (err) throw err;
  console.log(`Server is running at http://localhost:${config.port}`);
});

export default app;
