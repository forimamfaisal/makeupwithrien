export function offsetBookingTime(time, offset) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return "";
  const [hours, minutes] = time.split(":").map(Number);
  const result = hours * 60 + minutes + offset;
  if (result < 0 || result >= 1440) return "";
  return [Math.floor(result / 60), result % 60].map((value) => String(value).padStart(2, "0")).join(":");
}
