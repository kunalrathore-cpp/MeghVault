import assert from "node:assert/strict";
import test from "node:test";
import type { DirectoryItem } from "@/components/files/files.types";
import type { ItemAction } from "@/components/files/CardActions";
import { dispatchHomeItemAction } from "../../../../components/home/home-menu-actions";

type Event = { type: "dialog"; dialog: string; id: string } | { type: "navigate"; id: string } | { type: "download" | "star"; id: string };
function makeHandlers() {
  const events: Event[] = [];
  return {
    events,
    handlers: {
      openDialog: (dialog: string, item: DirectoryItem) => events.push({ type: "dialog", dialog, id: item.id }),
      navigate: (id: string) => events.push({ type: "navigate", id }),
      download: (item: DirectoryItem) => events.push({ type: "download", id: item.id }),
      toggleStar: (item: DirectoryItem) => events.push({ type: "star", id: item.id }),
    },
  };
}

const folder = { id: "64b000000000000000000001", kind: "folder", name: "Movies", parentId: null, source: "meghvault", modifiedAt: "", color: "blue" } as DirectoryItem;
const file = { id: "64b000000000000000000002", kind: "file", name: "movie.mp4", parentId: folder.id, source: "meghvault", modifiedAt: "" } as DirectoryItem;
const dialogActions: ItemAction[] = ["share", "rename", "move", "details", "trash"];

test("folder menu routes every action to the matching operation", async (t) => {
  const cases: Array<[ItemAction, Event]> = [
    ["preview", { type: "navigate", id: folder.id }],
    ["download", { type: "download", id: folder.id }],
    ["star", { type: "star", id: folder.id }],
    ["color", { type: "dialog", dialog: "folder-color", id: folder.id }],
    ...dialogActions.map((action) => [action, { type: "dialog", dialog: action, id: folder.id }] as [ItemAction, Event]),
  ];
  for (const [action, expected] of cases) {
    await t.test(action, () => {
      const { events, handlers } = makeHandlers();
      dispatchHomeItemAction(action, folder, handlers);
      assert.deepEqual(events, [expected]);
    });
  }
});

test("file menu routes every action to the matching operation", async (t) => {
  const cases: Array<[ItemAction, Event]> = [
    ["preview", { type: "dialog", dialog: "preview", id: file.id }],
    ["download", { type: "download", id: file.id }],
    ["star", { type: "star", id: file.id }],
    ...dialogActions.map((action) => [action, { type: "dialog", dialog: action, id: file.id }] as [ItemAction, Event]),
  ];
  for (const [action, expected] of cases) {
    await t.test(action, () => {
      const { events, handlers } = makeHandlers();
      dispatchHomeItemAction(action, file, handlers);
      assert.deepEqual(events, [expected]);
    });
  }
});

test("folder color action never opens a folder dialog for a file", () => {
  const { events, handlers } = makeHandlers();
  dispatchHomeItemAction("color", file, handlers);
  assert.deepEqual(events, []);
});
