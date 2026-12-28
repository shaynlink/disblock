/** What the calendar block shows: only the days of the repetition it has. */
import * as Blockly from "blockly";
import { WEEKDAYS, weekdayField } from "./calendar.ts";
import { CALENDAR_EXTENSION } from "./definitions/shared.ts";
import { showInputs } from "./optionKinds.ts";

/** Shows the days of the week or the day of the month only when the block repeats on them. */
function showCalendarDays(block: Blockly.Block, repeat: string): void {
  showInputs(block, (name) => {
    if (name === "DAY") {
      return repeat === "monthly";
    }
    return WEEKDAYS.some((day) => weekdayField(day) === name) ? repeat === "weekly" : undefined;
  });
}

/** Every calendar of a workspace, after it was loaded without sending events. */
export function showAllCalendarDays(workspace: Blockly.Workspace): void {
  for (const block of workspace.getBlocksByType("calendar")) {
    showCalendarDays(block, String(block.getFieldValue("REPEAT")));
  }
}

export function registerCalendar(): void {
  if (Blockly.Extensions.isRegistered(CALENDAR_EXTENSION)) {
    return;
  }
  Blockly.Extensions.register(CALENDAR_EXTENSION, function (this: Blockly.Block) {
    const sync = () => showCalendarDays(this, String(this.getFieldValue("REPEAT")));
    this.getField("REPEAT")?.setValidator((repeat: string) => {
      showCalendarDays(this, repeat);
      return undefined;
    });
    this.setOnChange((event) => {
      if (!event.isUiEvent) {
        sync();
      }
    });
    sync();
  });
}
