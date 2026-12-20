// The CLI uses the same preview database as Express; Workers supply their D1 binding instead.
import { db } from "./backend/preview-db.js";
import { createAuth } from "./lib/auth.ts";

export const auth = createAuth(db, process.env, `http://localhost:${process.env.PORT || 3000}`);
