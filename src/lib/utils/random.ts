import { randomBytes } from "node:crypto";

/** Short lowercase-alphanumeric suffix for id collisions. Not a secret. */
export const randomSuffix = (len = 4) =>
  Array.from(randomBytes(len), (b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");
