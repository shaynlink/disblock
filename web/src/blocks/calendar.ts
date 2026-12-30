/** The calendar trigger: its days, its time zone and its name. */
import type { CalendarRepeat, Trigger, Weekday } from "../types.ts";

type CalendarTrigger = Extract<Trigger, { type: "calendar" }>;

export const CALENDAR_REPEATS = [
  "daily",
  "weekly",
  "monthly",
] as const satisfies readonly CalendarRepeat["type"][];

export const WEEKDAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const satisfies readonly Weekday[];

/** The checkbox of a day on the block. */
export const weekdayField = (day: Weekday): string => day.toUpperCase();

function daysOf(repeat: CalendarRepeat): string {
  switch (repeat.type) {
    case "daily":
      return "every day";
    case "weekly": {
      const names = WEEKDAYS.filter((day) => repeat.days.includes(day)).map(
        (day) => day[0].toUpperCase() + day.slice(1, 3),
      );
      return `every ${names.join(", ")}`;
    }
    case "monthly":
      return `every month on day ${repeat.day}`;
  }
}

/** The time of a calendar on a 24-hour clock, `09:05`. */
export function clock({ hour, minute }: Pick<CalendarTrigger, "hour" | "minute">): string {
  return [hour, minute].map((part) => String(part).padStart(2, "0")).join(":");
}

/** The trigger's name, as the server writes it in the activity log. */
export function calendarLabel(trigger: CalendarTrigger): string {
  return `${daysOf(trigger.repeat)} at ${clock(trigger)} (${trigger.timezone.trim()})`;
}

/** Whether the browser knows a time zone by that name. */
export function isTimezone(name: string): boolean {
  if (!/^[A-Za-z]/.test(name)) {
    return false;
  }
  try {
    return Boolean(new Intl.DateTimeFormat("en", { timeZone: name }));
  } catch {
    return false;
  }
}
