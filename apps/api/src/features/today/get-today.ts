import type { TodayItem, TodayResponse } from "@reward-planner/types";

import type {
  DailyPlanItemRecord,
  PlanningItemRecord,
  TaskRecord,
  TodayDataSource,
} from "./today-data-source";

export async function getToday(
  requestedDate: string | undefined,
  dataSource: TodayDataSource,
  now = new Date(),
): Promise<TodayResponse> {
  const timezone = await dataSource.getTimezone();
  const currentDate = serverCalendarDate(now, timezone ?? "UTC");
  const date = requestedDate ?? currentDate;
  const [dailyPlan, timedPlanningItems] = await Promise.all([
    dataSource.getDailyPlan(date),
    dataSource.getTimedPlanningItemsForDate(date),
  ]);
  const dailyPlanItems = dailyPlan
    ? await dataSource.getDailyPlanItems(dailyPlan.id)
    : [];
  const draftPlanningItems =
    dailyPlan?.status === "draft"
      ? await dataSource.getPlanningItemsForTasks(
          dailyPlanItems.map((item) => item.taskId),
          date,
        )
      : [];
  const taskIds = unique([
    ...dailyPlanItems.map((item) => item.taskId),
    ...timedPlanningItems.map((item) => item.taskId),
  ]);
  const tasks = await dataSource.getTasks(taskIds);
  const tasksById = new Map(tasks.map((task) => [task.id, task]));
  const planningItemsByTaskId = new Map(
    draftPlanningItems.map((item) => [item.taskId, item]),
  );
  const dailyPlanItemsByTaskId = new Map(
    dailyPlanItems.map((item) => [item.taskId, item]),
  );
  const items: TodayResponse["items"] = {
    mustDo: [],
    plan: [],
    addedLater: [],
  };

  for (const item of dailyPlanItems) {
    const todayItem = toTodayItem(
      item,
      dailyPlan?.status === "committed",
      tasksById,
      planningItemsByTaskId,
      date <= currentDate,
    );

    if (item.origin === "added_later") {
      items.addedLater.push(todayItem);
    } else if (item.priority === "must_do") {
      items.mustDo.push(todayItem);
    } else {
      items.plan.push(todayItem);
    }
  }

  return {
    date,
    timezone,
    execution: { currentDate, available: date === currentDate && dailyPlan?.status === "committed" },
    dailyPlan: dailyPlan
      ? {
          id: dailyPlan.id,
          status: dailyPlan.status,
          snapshotCreatedAt: dailyPlan.snapshotCreatedAt,
        }
      : null,
    items,
    schedule: {
      timedTasks: timedPlanningItems.map((planningItem) => {
        const dailyPlanItem = dailyPlanItemsByTaskId.get(planningItem.taskId);

        return {
          planningItemId: planningItem.id,
          dailyPlanItemId: dailyPlanItem?.id ?? null,
          taskId: planningItem.taskId,
          title: getTaskTitle(planningItem.taskId, tasksById),
          startTime: planningItem.startTime,
          endTime: planningItem.endTime,
          countsTowardDaily: Boolean(dailyPlanItem),
        };
      }),
      calendarEvents: [],
    },
    dailyStatus: dailyPlan?.status === "committed" ? {
      available: true,
      totalItems: dailyPlan.totalItems,
      completedItems: dailyPlan.completedItems,
      mustDoItems: dailyPlan.mustDoItems,
      completedMustDoItems: dailyPlan.completedMustDoItems,
      completionRate: dailyPlan.completionRate,
      isQualified: dailyPlan.isQualified,
      qualifiedAt: dailyPlan.qualifiedAt,
      calculatedAt: dailyPlan.calculatedAt,
    } : { available: false, reason: dailyPlan ? "draft" : "no_plan" },
    activeProjects: {
      available: false,
      items: [],
    },
  };
}

function toTodayItem(
  item: DailyPlanItemRecord,
  isCommitted: boolean,
  tasksById: Map<string, TaskRecord>,
  planningItemsByTaskId: Map<string, PlanningItemRecord>,
  canRescheduleDate: boolean,
): TodayItem {
  const planningItem = planningItemsByTaskId.get(item.taskId);
  const task = tasksById.get(item.taskId);

  return {
    id: item.id,
    taskId: item.taskId,
    origin: item.origin,
    priority: item.priority,
    resultStatus: item.resultStatus,
    title: isCommitted
      ? item.titleSnapshot
      : getTaskTitle(item.taskId, tasksById),
    plannedStartTime: isCommitted
      ? item.plannedStartTimeSnapshot
      : planningItem?.startTime ?? null,
    plannedEndTime: isCommitted
      ? item.plannedEndTimeSnapshot
      : planningItem?.endTime ?? null,
    completedAtOnDay: item.completedAtOnDay,
    rescheduledToDate: item.rescheduledToDate,
    canReschedule: isCommitted && canRescheduleDate && item.resultStatus === "pending"
      && task?.status === "open" && task.projectId === null && task.milestoneId === null,
  };
}

function getTaskTitle(taskId: string, tasksById: Map<string, TaskRecord>) {
  const task = tasksById.get(taskId);

  if (!task) {
    throw new Error("A Task referenced by Today data could not be read.");
  }

  return task.title;
}

function unique(values: string[]) {
  return [...new Set(values)];
}

function serverCalendarDate(now: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  return ["year", "month", "day"].map((name) => parts.find((part) => part.type === name)!.value).join("-");
}
