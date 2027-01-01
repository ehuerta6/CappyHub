import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

vi.mock("@/app/(protected)/events/actions", () => ({
  deleteEvent: vi.fn(),
  previewEventDeletion: vi.fn(),
}));
vi.mock("@/app/(protected)/events/time-slot-actions", () => ({
  changeTimeSlotSignup: vi.fn(),
  assignBulkOfficersToTimeSlots: vi.fn(),
}));
vi.mock("@/app/(protected)/tasks/actions", () => ({
  removeTask: vi.fn(),
  previewTaskDeletion: vi.fn(),
}));
vi.mock("@/app/(protected)/officers/warning-actions", () => ({
  createWarning: vi.fn(),
  decideWarning: vi.fn(),
  deleteWarning: vi.fn(),
  previewWarningDeletion: vi.fn(),
}));
vi.mock("@/app/(protected)/points/actions", () => ({
  editPointTransaction: vi.fn(),
  removePointTransaction: vi.fn(),
  previewPointDeletion: vi.fn(),
}));

import {
  ConfirmationDialog,
  confirmationContextValue,
  focusTriggerWhenReady,
} from "@/components/ui/confirmation-dialog";
import {
  ActionFeedback,
  dialogContentClassName,
  dialogDescriptionClassName,
  dialogFooterClassName,
  dialogHeaderClassName,
  dialogSurfaceClassName,
  dialogTitleClassName,
} from "@/components/ui";
import { recurrenceScopeLabels } from "@/components/forms/recurrence-scope";
import { DeleteEventForm } from "@/app/(protected)/events/event-controls";
import { TaskDeleteForm } from "@/app/(protected)/tasks/task-remove-form";
import { DeleteWarningForm } from "@/app/(protected)/officers/warning-forms";
import PointActions from "@/app/(protected)/points/point-actions";
import { PointHistoryState } from "@/app/(protected)/points/point-history-state";

it("labels the native dialog and gives only Confirm submit behavior", () => {
  const html = renderToStaticMarkup(
    createElement(
      "form",
      { action: async () => {} },
      createElement(ConfirmationDialog, {
        title: "Remove Task?",
        description: "This removes the selected Task.",
        triggerLabel: "Remove task",
        confirmLabel: "Remove Task",
        destructive: true,
      }),
    ),
  );

  const titleId = html.match(/<h2 id="([^"]+)"/)?.[1];
  const descriptionId = html.match(/<p id="([^"]+)"/)?.[1];
  expect(html).toContain("<dialog");
  expect(titleId).toBeTruthy();
  expect(descriptionId).toBeTruthy();
  expect(html).toContain(`aria-labelledby="${titleId}"`);
  expect(html).toContain(`aria-describedby="${descriptionId}"`);
  expect(html).toContain('<button type="button"');
  expect(html.match(/type="submit"/g)).toHaveLength(1);
  expect(html).toContain("Cancel");
  expect(html).toContain("Remove Task");
});

it("uses one presentation recipe across existing native dialogs", () => {
  const html = renderToStaticMarkup(
    createElement(ConfirmationDialog, {
      title: "Remove?",
      description: "This action is permanent.",
      triggerLabel: "Remove",
      confirmLabel: "Remove",
      destructive: true,
    }),
  );

  expect(html).toContain(`class="${dialogSurfaceClassName}"`);
  expect(html).toContain(`class="${dialogContentClassName}"`);
  expect(html).toContain(`class="${dialogHeaderClassName}"`);
  expect(html).toContain(`class="${dialogTitleClassName}"`);
  expect(html).toContain(`class="${dialogDescriptionClassName}"`);
  expect(html).toContain(`class="${dialogFooterClassName}"`);
  expect(dialogSurfaceClassName).toContain("overflow-y-auto");
  expect(dialogContentClassName).toBe("space-y-4");
  expect(dialogHeaderClassName).toBe("space-y-1.5");
  expect(dialogTitleClassName).toContain("text-lg font-semibold");
  expect(dialogDescriptionClassName).toBe("text-sm leading-5 text-secondary");
  expect(dialogFooterClassName).toContain("border-t border-border");
  expect(html).toContain("button-danger");
});

it("restores focus only to a connected enabled trigger when submission is idle", () => {
  const focus = vi.fn();

  focusTriggerWhenReady({ disabled: false, isConnected: true, focus }, false);
  expect(focus).toHaveBeenCalledOnce();

  const disabledFocus = vi.fn();
  focusTriggerWhenReady(
    { disabled: true, isConnected: true, focus: disabledFocus },
    false,
  );
  expect(disabledFocus).not.toHaveBeenCalled();

  const pendingFocus = vi.fn();
  focusTriggerWhenReady(
    { disabled: true, isConnected: true, focus: pendingFocus },
    true,
  );
  expect(pendingFocus).not.toHaveBeenCalled();

  const disconnectedFocus = vi.fn();
  focusTriggerWhenReady(
    { disabled: false, isConnected: false, focus: disconnectedFocus },
    false,
  );
  expect(disconnectedFocus).not.toHaveBeenCalled();
  expect(() => focusTriggerWhenReady(null, false)).not.toThrow();
});

it.each([
  ["occurrence", "This occurrence"],
  ["following", "This and following occurrences"],
  ["series", "All occurrences"],
])(
  "reads the selected recurrence scope %s from form values",
  (scope, label) => {
    const formData = new FormData();
    formData.set("scope", scope);
    expect(
      confirmationContextValue(formData, {
        label: "Scope",
        fieldName: "scope",
        values: recurrenceScopeLabels,
        defaultValue: "occurrence",
      }),
    ).toBe(label);
  },
);

it("names each target, explains survivors and allows scoped permanent deletion", () => {
  const event = renderToStaticMarkup(
    createElement(DeleteEventForm, {
      eventId: 9,
      targetName: "Workshop",
      seriesId: 2,
      revision: 3,
    }),
  );
  const task = renderToStaticMarkup(
    createElement(TaskDeleteForm, {
      taskId: 24,
      targetName: "Flyer",
      series: { id: 2, revision: 3 },
    }),
  );
  expect(event).toContain("Workshop");
  expect(event).toContain("Officers and linked Tasks remain");
  expect(task).toContain("Flyer");
  expect(task).toContain("independent manual Points remain");
  for (const html of [event, task]) {
    expect(html).toContain("This occurrence");
    expect(html).toContain("This and following occurrences");
    expect(html).toContain("All occurrences");
    expect(html).toContain("This cannot be undone.");
    expect(html).not.toContain("Restore");
  }
});

it("offers permanent Warning deletion without restoration", () => {
  const html = renderToStaticMarkup(
    createElement(DeleteWarningForm, { warningId: 7, officerId: 3 }),
  );
  expect(html).toContain("Delete manual Warning #7?");
  expect(html).toContain("cannot be undone");
  expect(html).not.toContain("Restore");
});

it("explains permanent Point deletion and retains feedback", () => {
  const pointHtml = renderToStaticMarkup(
    createElement(
      PointHistoryState,
      { initialAmounts: [{ transactionId: 8, points: 2 }] },
      createElement(PointActions, { transactionId: 8, points: 2 }),
    ),
  );
  const feedbackHtml = renderToStaticMarkup(
    createElement("form", null, [
      createElement(ActionFeedback, {
        key: "success",
        state: { error: "", success: "Point transaction removed" },
      }),
      createElement(ActionFeedback, {
        key: "error",
        state: { error: "Admin required", success: "" },
      }),
    ]),
  );

  expect(pointHtml).toContain("Delete Point transaction #8?");
  expect(pointHtml).toContain("cannot be undone");
  expect(pointHtml).toMatch(
    /type="button" class="button-secondary[^"]*">.*<span>Edit points<\/span><\/button>/,
  );
  expect(pointHtml).not.toContain('name="points"');
  expect(pointHtml).toContain("<span>Delete</span></button>");
  expect(feedbackHtml).toContain('role="status"');
  expect(feedbackHtml).toContain('role="alert"');
});
