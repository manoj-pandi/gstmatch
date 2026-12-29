// Money moves through the API as Prisma Decimals (rupees) and is worked with as
// whole paise, so sums are exact. Never parse money with parseFloat.

// A Prisma Decimal (or its string) to whole paise, without floats: "1234.5" -> 123450.
export const toPaise = (value: unknown): number => {
  if (value === null || value === undefined) return 0;
  const text = String(value).trim();
  const negative = text.startsWith("-");
  const [whole = "0", fraction = ""] = text.replace(/^[-+]/, "").split(".");
  const paise = Number(whole) * 100 + Number(`${fraction}00`.slice(0, 2));
  return negative ? -paise : paise;
};

export const toPaiseOrNull = (value: unknown) => (value === null || value === undefined ? null : toPaise(value));

// Rupees as a number for JSON (up to 2 decimals): 123450 -> 1234.5
export const rupees = (paise: number) => paise / 100;
