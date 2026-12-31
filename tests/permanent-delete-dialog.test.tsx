// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PermanentDeleteDialog } from "@/components/ui/permanent-delete-dialog";

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
});

async function render(
  preview: (data: FormData) => Promise<{ impact: string } | { error: string }>,
) {
  const submit = vi.fn();
  await act(async () =>
    root.render(
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit(new FormData(event.currentTarget));
        }}
      >
        <PermanentDeleteDialog
          title="Delete task A?"
          description="Officers stay."
          triggerLabel="Delete task"
          preview={preview}
        >
          <input type="checkbox" name="series" />
        </PermanentDeleteDialog>
      </form>,
    ),
  );
  await click("Delete task");
  return submit;
}
function button(label: string) {
  return Array.from(host.querySelectorAll("button")).find(
    (b) => b.textContent === label,
  )!;
}
async function click(label: string) {
  await act(async () => button(label).click());
}
async function type(value: string) {
  const input = host.querySelector<HTMLInputElement>('[name="deleteToken"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  return input;
}

it("requires a separate confirmation and sends the authorized impact only once", async () => {
  const submit = await render(async () => ({
    impact: "Task A and 2 assignments",
  }));
  expect(host.textContent).toContain("This cannot be undone.");
  expect(host.textContent).toContain("Task A and 2 assignments");
  for (const token of ["", "Delete", "DELETE ", "delete"]) {
    await type(token);
    expect(button("Delete").disabled).toBe(true);
  }
  const input = await type("DELETE");
  expect(button("Delete").disabled).toBe(false);
  expect(
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      }),
    ),
  ).toBe(false);
  expect(submit).not.toHaveBeenCalled();
  await click("Delete");
  await click("Delete");
  expect(submit).toHaveBeenCalledTimes(1);
  expect(Object.fromEntries(submit.mock.calls[0][0])).toMatchObject({
    deleteToken: "DELETE",
    deleteImpact: "Task A and 2 assignments",
  });
});

it("retries failed previews and forgets confirmation on scope changes or cancel", async () => {
  const preview = vi
    .fn(async (data: FormData) => ({
      impact: data.has("series") ? "4 tasks" : "1 task",
    }))
    .mockRejectedValueOnce(new Error());
  const submit = await render(preview);
  expect(host.querySelector('[role="alert"]')).toBeTruthy();
  expect(button("Delete").disabled).toBe(true);
  await click("Retry");
  await type("DELETE");
  await act(async () =>
    host.querySelector<HTMLInputElement>('[name="series"]')!.click(),
  );
  expect(host.textContent).toContain("4 tasks");
  expect(button("Delete").disabled).toBe(true);
  await type("DELETE");
  await click("Cancel");
  expect(document.activeElement).toBe(button("Delete task"));
  await click("Delete task");
  expect(button("Delete").disabled).toBe(true);
  expect(submit).not.toHaveBeenCalled();
});
