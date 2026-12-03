import { describe, expect, it, vi } from "vitest";

import { getToday } from "./get-today";
import type { TodayDataSource } from "./today-data-source";

const date = "2026-09-29";
const qualification = {
  totalItems: 7, completedItems: 3, mustDoItems: 1, completedMustDoItems: 0,
  completionRate: 42.85, isQualified: false, qualifiedAt: null,
  calculatedAt: "2026-09-29T02:00:00Z",
};

describe("getToday", () => {
  it.each([["Asia/Shanghai", "2026-11-25"], ["UTC", "2026-11-24"], [null, "2026-11-24"]])(
    "uses the account date for implicit Today at UTC+8 midnight with timezone %s", async (timezone, date) => {
      const plan = vi.fn(async () => ({ id: "plan", status: "committed" as const, ...qualification,
        snapshotCreatedAt: "2026-11-24T16:15:00Z" }));
      const result = await getToday(undefined, createDataSource({
        getTimezone: async () => timezone,
        getDailyPlan: plan,
      }), new Date("2026-11-24T16:30:00Z"));
      expect(plan).toHaveBeenCalledExactlyOnceWith(date);
      expect(result.date).toBe(date);
      expect(result.execution).toEqual({ currentDate: date, available: true });
    },
  );

  it("reads rescheduled historical truth after later global completion without changing snapshots or Daily counters", async () => {
    const result = await getToday("2026-09-21", createDataSource({
      getDailyPlan: async () => ({ id: "history", status: "committed", snapshotCreatedAt: "2026-09-21T00:00:00Z", ...qualification }),
      getDailyPlanItems: async () => [dailyItem({ resultStatus: "rescheduled", rescheduledToDate: "2026-09-22",
        titleSnapshot: "Historical title", plannedStartTimeSnapshot: "09:00:00", plannedEndTimeSnapshot: "10:00:00" })],
      getTasks: async () => [{ id: "task", title: "Later global title", status: "completed", projectId: null, milestoneId: null }],
    }), new Date("2026-09-23T12:00:00Z"));
    expect(result.items.plan[0]).toMatchObject({ taskId: "task", resultStatus: "rescheduled", rescheduledToDate: "2026-09-22",
      title: "Historical title", plannedStartTime: "09:00:00", plannedEndTime: "10:00:00", canReschedule: false });
    expect(result.dailyStatus).toEqual({ available: true, ...qualification });
  });
  it.each([
    ["2026-09-21", "committed", "pending", "open", null, null, true],
    ["2026-09-20", "committed", "pending", "open", null, null, true],
    ["2026-09-22", "committed", "pending", "open", null, null, false],
    ["2026-09-21", "draft", "pending", "open", null, null, false],
    ["2026-09-21", "committed", "completed", "open", null, null, false],
    ["2026-09-21", "committed", "cancelled", "open", null, null, false],
    ["2026-09-21", "committed", "rescheduled", "open", null, null, false],
    ["2026-09-21", "committed", "incomplete", "open", null, null, false],
    ["2026-09-21", "committed", "pending", "completed", null, null, false],
    ["2026-09-21", "committed", "pending", "open", "project", null, false],
    ["2026-09-21", "committed", "pending", "open", null, "milestone", false],
  ] as const)("returns server-owned reschedule eligibility: %s %s %s %s %s %s", async (requested, status, resultStatus, taskStatus, projectId, milestoneId, expected) => {
    const result = await getToday(requested, createDataSource({
      getDailyPlan: async () => ({ id: "plan", status, snapshotCreatedAt: "2026-09-21T00:00:00Z", ...qualification }),
      getDailyPlanItems: async () => [dailyItem({ resultStatus })],
      getTasks: async () => [{ id: "task", title: "Current title", status: taskStatus, projectId, milestoneId }],
    }), new Date("2026-09-21T12:00:00Z"));
    expect(result.items.plan[0].canReschedule).toBe(expected);
    expect(result.items.plan[0].resultStatus).toBe(resultStatus);
  });
  it.each(["2026-10-25", "2026-10-26", "2026-10-27"])("reads stored qualification for %s without deriving it from global Tasks or visible rows", async (requested) => {
    const persisted = { ...qualification, totalItems: 5, completedItems: 4,
      mustDoItems: 2, completedMustDoItems: 2, completionRate: 80, isQualified: true,
      qualifiedAt: "2026-10-25T01:00:00Z" };
    const result = await getToday(requested, createDataSource({
      getDailyPlan: async () => ({ id: "plan", status: "committed", snapshotCreatedAt: "2026-10-25T00:00:00Z", ...persisted }),
    }), new Date("2026-10-26T12:00:00Z"));
    expect(result.dailyStatus).toEqual({ available: true, ...persisted });
    expect(result.execution.available).toBe(requested === "2026-10-26");
  });
  it.each([
    ["2026-10-25T16:30:00Z", "Asia/Shanghai", "2026-10-26", "committed", true],
    ["2026-10-25T16:30:00Z", "Asia/Shanghai", "2026-10-25", "committed", false],
    ["2026-10-25T16:30:00Z", "UTC", "2026-10-25", "draft", false],
    ["2026-10-25T16:30:00Z", null, "2026-10-25", "committed", true],
  ] as const)("returns execution eligibility from server date/timezone: %s %s %s %s", async (now, timezone, requested, status, available) => {
    const result = await getToday(requested, createDataSource({
      getTimezone: async () => timezone,
      getDailyPlan: async () => ({ id: "plan", status, ...qualification, snapshotCreatedAt: status === "committed" ? now : null }),
    }), new Date(now));
    expect(result.execution).toEqual({ currentDate: timezone === "Asia/Shanghai" ? "2026-10-26" : "2026-10-25", available });
    expect(result.dailyStatus).toEqual(status === "committed" ? { available: true, ...qualification } : { available: false, reason: "draft" });
  });

  it("returns the per-day result instead of deriving completion from global Task state", async () => {
    const result = await getToday(date, createDataSource({
      getDailyPlan: async () => ({ id: "plan", status: "committed", ...qualification, snapshotCreatedAt: "2026-09-29T00:00:00Z" }),
      getDailyPlanItems: async () => [dailyItem({ titleSnapshot: "Frozen title", plannedStartTimeSnapshot: "09:00:00",
        resultStatus: "completed", completedAtOnDay: "2026-09-29T01:00:00Z" })],
      getTasks: async () => [{ id: "task", title: "Changed current title", status: "open", projectId: null, milestoneId: null }],
    }));
    expect(result.items.plan[0]).toMatchObject({ title: "Frozen title", plannedStartTime: "09:00:00",
      resultStatus: "completed", completedAtOnDay: "2026-09-29T01:00:00Z" });
  });
  it.each(["must_do", "plan"] as const)("keeps committed Added Later %s separate and frozen", async (priority) => {
    const result = await getToday(date, createDataSource({
      getDailyPlan: async () => ({ id: "committed", status: "committed", ...qualification, snapshotCreatedAt: "2026-09-29T01:00:00Z" }),
      getDailyPlanItems: async () => [
        dailyItem({ id: "initial-must", taskId: "must", priority: "must_do", titleSnapshot: "Initial Must-do" }),
        dailyItem({ id: "initial-plan", taskId: "plan", titleSnapshot: "Initial Plan" }),
        dailyItem({ id: "later-item", taskId: "later", origin: "added_later", priority,
          titleSnapshot: "Added Later frozen title", plannedStartTimeSnapshot: "11:00:00", plannedEndTimeSnapshot: "12:00:00" }),
      ],
      getTasks: async () => [{ id: "must", title: "Changed Must-do", status: "open", projectId: null, milestoneId: null }, { id: "plan", title: "Changed Plan", status: "open", projectId: null, milestoneId: null }, { id: "later", title: "Changed Later", status: "open", projectId: null, milestoneId: null }],
    }));
    expect(result.items.mustDo.map((item) => item.id)).toEqual(["initial-must"]);
    expect(result.items.plan.map((item) => item.id)).toEqual(["initial-plan"]);
    expect(result.items.addedLater).toEqual([expect.objectContaining({
      id: "later-item", taskId: "later", origin: "added_later", priority, resultStatus: "pending",
      title: "Added Later frozen title", plannedStartTime: "11:00:00", plannedEndTime: "12:00:00",
    })]);
    expect(result.dailyStatus).toEqual({ available: true, ...qualification });
  });

  it("uses the current title and only times scheduled for the Draft date", async () => {
    const getPlanningItemsForTasks = vi.fn(async (_taskIds: string[], requestedDate: string) => {
      expect(requestedDate).toBe(date);
      return [{ id: "planning-same-date", taskId: "same-date", startTime: "09:00:00", endTime: "10:00:00" }];
    });
    const result = await getToday(date, createDataSource({
      getDailyPlan: async () => ({ id: "draft", status: "draft", ...qualification, snapshotCreatedAt: null }),
      getDailyPlanItems: async () => [
        dailyItem({ id: "same", taskId: "same-date", titleSnapshot: "Provisional title" }),
        dailyItem({ id: "other", taskId: "other-date", plannedStartTimeSnapshot: "14:00:00", plannedEndTimeSnapshot: "15:00:00" }),
      ],
      getTasks: async () => [
        { id: "same-date", title: "Current Task title", status: "open", projectId: null, milestoneId: null }, { id: "other-date", title: "Other date Task", status: "open", projectId: null, milestoneId: null },
      ],
      getPlanningItemsForTasks,
    }));
    expect(getPlanningItemsForTasks).toHaveBeenCalledWith(["same-date", "other-date"], date);
    expect(result.items.plan[0]).toMatchObject({ title: "Current Task title", plannedStartTime: "09:00:00", plannedEndTime: "10:00:00" });
    expect(result.items.plan[1]).toMatchObject({ plannedStartTime: null, plannedEndTime: null });
    expect(result.items.addedLater).toEqual([]);
    expect(result.dailyStatus).toEqual({ available: false, reason: "draft" });
  });

  it("returns an empty Daily Plan while preserving independent timed Tasks", async () => {
    const result = await getToday(
      date,
      createDataSource({
        getTimezone: async () => null,
        getTimedPlanningItemsForDate: async () => [
          {
            id: "planning-independent",
            taskId: "task-independent",
            startTime: "09:00:00",
            endTime: "10:00:00",
          },
        ],
        getTasks: async () => [
          { id: "task-independent", title: "Independent timed Task", status: "open", projectId: null, milestoneId: null },
        ],
      }),
    );

    expect(result.dailyPlan).toBeNull();
    expect(result.items).toEqual({ mustDo: [], plan: [], addedLater: [] });
    expect(result.schedule.timedTasks).toEqual([
      {
        planningItemId: "planning-independent",
        dailyPlanItemId: null,
        taskId: "task-independent",
        title: "Independent timed Task",
        startTime: "09:00:00",
        endTime: "10:00:00",
        countsTowardDaily: false,
      },
    ]);
    expect(result.schedule.calendarEvents).toEqual([]);
    expect(result.dailyStatus).toEqual({ available: false, reason: "no_plan" });
    expect(result.activeProjects).toEqual({ available: false, items: [] });
  });

  it("uses current Task and Planning Item values for a Draft", async () => {
    const result = await getToday(
      date,
      createDataSource({
        getTimezone: async () => "Asia/Shanghai",
        getDailyPlan: async () => ({
          id: "plan-draft",
          status: "draft",
          ...qualification, snapshotCreatedAt: null,
        }),
        getDailyPlanItems: async () => [
          dailyItem({
            id: "item-must-do",
            taskId: "task-must-do",
            priority: "must_do",
            titleSnapshot: "Stale Must-do snapshot",
          }),
          dailyItem({
            id: "item-plan",
            taskId: "task-plan",
            titleSnapshot: "Stale Plan snapshot",
          }),
          dailyItem({
            id: "item-added-later",
            taskId: "task-added-later",
            origin: "added_later",
            priority: "must_do",
            titleSnapshot: "Stale Added Later snapshot",
          }),
        ],
        getPlanningItemsForTasks: async () => [
          {
            id: "planning-must-do",
            taskId: "task-must-do",
            startTime: "08:00:00",
            endTime: "09:00:00",
          },
          {
            id: "planning-plan",
            taskId: "task-plan",
            startTime: null,
            endTime: null,
          },
          {
            id: "planning-added-later",
            taskId: "task-added-later",
            startTime: "14:00:00",
            endTime: "15:00:00",
          },
        ],
        getTimedPlanningItemsForDate: async () => [
          {
            id: "planning-must-do",
            taskId: "task-must-do",
            startTime: "08:00:00",
            endTime: "09:00:00",
          },
          {
            id: "planning-independent",
            taskId: "task-independent",
            startTime: "16:00:00",
            endTime: null,
          },
        ],
        getTasks: async () => [
          { id: "task-must-do", title: "Current Must-do title", status: "open", projectId: null, milestoneId: null },
          { id: "task-plan", title: "Current Plan title", status: "open", projectId: null, milestoneId: null },
          { id: "task-added-later", title: "Current Added Later title", status: "open", projectId: null, milestoneId: null },
          { id: "task-independent", title: "Independent Task", status: "open", projectId: null, milestoneId: null },
        ],
      }),
    );

    expect(result.timezone).toBe("Asia/Shanghai");
    expect(result.items.mustDo[0]).toMatchObject({
      id: "item-must-do",
      title: "Current Must-do title",
      plannedStartTime: "08:00:00",
      plannedEndTime: "09:00:00",
    });
    expect(result.items.plan[0]).toMatchObject({
      id: "item-plan",
      title: "Current Plan title",
    });
    expect(result.items.addedLater).toHaveLength(1);
    expect(result.items.addedLater[0]).toMatchObject({
      id: "item-added-later",
      origin: "added_later",
      priority: "must_do",
      title: "Current Added Later title",
    });
    expect(result.schedule.timedTasks).toEqual([
      expect.objectContaining({
        taskId: "task-must-do",
        dailyPlanItemId: "item-must-do",
        countsTowardDaily: true,
      }),
      expect.objectContaining({
        taskId: "task-independent",
        dailyPlanItemId: null,
        countsTowardDaily: false,
      }),
    ]);
  });

  it("uses frozen title and time snapshots for a committed plan", async () => {
    const result = await getToday(
      date,
      createDataSource({
        getDailyPlan: async () => ({
          id: "plan-committed",
          status: "committed",
          ...qualification, snapshotCreatedAt: "2026-09-29T01:00:00.000Z",
        }),
        getDailyPlanItems: async () => [
          dailyItem({
            id: "item-committed",
            taskId: "task-committed",
            titleSnapshot: "Frozen title",
            plannedStartTimeSnapshot: "10:00:00",
            plannedEndTimeSnapshot: "11:00:00",
          }),
        ],
        getTimedPlanningItemsForDate: async () => [
          {
            id: "planning-committed",
            taskId: "task-committed",
            startTime: "17:00:00",
            endTime: "18:00:00",
          },
        ],
        getTasks: async () => [
          { id: "task-committed", title: "Changed global title", status: "open", projectId: null, milestoneId: null },
        ],
      }),
    );

    expect(result.items.plan[0]).toMatchObject({
      title: "Frozen title",
      plannedStartTime: "10:00:00",
      plannedEndTime: "11:00:00",
    });
    expect(result.schedule.timedTasks[0]).toMatchObject({
      taskId: "task-committed",
      title: "Changed global title",
      startTime: "17:00:00",
      dailyPlanItemId: "item-committed",
      countsTowardDaily: true,
    });
  });
});

function createDataSource(
  overrides: Partial<TodayDataSource> = {},
): TodayDataSource {
  return {
    getTimezone: async () => null,
    getDailyPlan: async () => null,
    getDailyPlanItems: async () => [],
    getPlanningItemsForTasks: async () => [],
    getTimedPlanningItemsForDate: async () => [],
    getTasks: async () => [],
    ...overrides,
  };
}

function dailyItem(
  overrides: Partial<Awaited<ReturnType<TodayDataSource["getDailyPlanItems"]>>[number]> = {},
) {
  return {
    id: "daily-item",
    taskId: "task",
    origin: "initial" as const,
    priority: "plan" as const,
    resultStatus: "pending" as const,
    titleSnapshot: "Snapshot title",
    plannedStartTimeSnapshot: null,
    plannedEndTimeSnapshot: null,
    completedAtOnDay: null,
    rescheduledToDate: null,
    ...overrides,
  };
}
