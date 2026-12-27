import { formatEventSchedule } from "./presentation";

export type EventSummaryInput = {
  name: string;
  eventType?: string | null;
  startsAt: string;
  endsAt: string;
  location?: string | null;
  pointsLabel?: string | null;
  canonicalUrl: string;
  checkinUrl?: string | null;
};

/**
 * Build a clean, generic plain-text summary of an event suitable for pasting
 * into messages, notes, or announcements.
 */
export function formatEventDetailsText(input: EventSummaryInput): string {
  const lines: string[] = [];
  const title = input.eventType
    ? `${input.name} (${input.eventType})`
    : input.name;
  lines.push(title);
  lines.push(`When: ${formatEventSchedule(input.startsAt, input.endsAt)} MT`);

  const location = input.location?.trim();
  if (location) {
    lines.push(`Where: ${location}`);
  }

  const points = input.pointsLabel?.trim();
  if (points) {
    lines.push(`Points: ${points}`);
  }

  lines.push(`Details: ${input.canonicalUrl}`);

  const checkinUrl = input.checkinUrl?.trim();
  if (checkinUrl) {
    lines.push(`Check-in: ${checkinUrl}`);
  }

  return lines.join("\n");
}
