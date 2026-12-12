import { app } from "./app.js";

// start the API on PORT from .env, or 4000 when coding locally
const port = Number(process.env.PORT) || 4000;

app.listen(port, () => {
  console.log(`API running on http://localhost:${port}`);
});