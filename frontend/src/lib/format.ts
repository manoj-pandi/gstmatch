// Format a number as Indian rupees with Indian digit grouping.
// formatINR(184600)  ->  "₹1,84,600"
export function formatINR(amount: number) {
  return "₹" + Math.round(amount).toLocaleString("en-IN");
}
