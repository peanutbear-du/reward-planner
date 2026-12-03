// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { TodayItem, TodayResponse } from "@reward-planner/types";

import { TodayPage } from "./TodayPage";
import { localDate, shiftDate } from "./date";

function empty(date: string): TodayResponse {
  return { date, timezone: null, dailyPlan: null,
    execution: { currentDate: localDate(), available: false },
    items: { mustDo: [], plan: [], addedLater: [] },
    schedule: { timedTasks: [], calendarEvents: [] },
    dailyStatus: { available: false, reason: "no_plan" }, activeProjects: { available: false, items: [] } };
}

let days: Map<string, TodayResponse>;
let titles: Map<string, string>;
let fetchMock: Mock<(url: URL, options: RequestInit) => Promise<Response>>;
let failNextPut: boolean;
let failReads: boolean;
let created: number;
let failExecution: boolean;
let executionDate: string;
const day = () => days.get(localDate())!;

beforeEach(() => {
  // jsdom lacks the native dialog methods; real focus/modal behavior is verified in Chrome.
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
  days = new Map([[localDate(), empty(localDate())]]);
  titles = new Map(); created = 0; failNextPut = false; failReads = false;
  failExecution = false; executionDate = localDate();
  fetchMock = vi.fn(async (url: URL, options: RequestInit) => {
    expect((options.headers as Record<string, string>).Authorization).toBe("Bearer browser-session");
    if (url.pathname === "/api/today") {
      if (failReads) return new Response(null, { status: 503 });
      const date = url.searchParams.get("date") ?? executionDate;
      const data = days.get(date) ?? empty(date);
      data.execution = { currentDate: executionDate, available: date === executionDate && data.dailyPlan?.status === "committed" };
      for (const item of [...data.items.mustDo, ...data.items.plan, ...data.items.addedLater]) {
        item.canReschedule = data.dailyPlan?.status === "committed" && date <= executionDate && item.resultStatus === "pending";
      }
      return Response.json(data);
    }
    const input = JSON.parse(options.body as string);
    if (url.pathname === "/api/commands/task/create") {
      expect(input.schedule).toBeNull();
      const id = `task-${++created}`; titles.set(id, input.title);
      return Response.json({ data: { task: { id } }, effects: ["task_created"] });
    }
    const current = days.get(input.date) ?? empty(input.date);
    days.set(input.date, current);
    if (url.pathname.endsWith("/reschedule")) {
      const item = [...current.items.mustDo, ...current.items.plan, ...current.items.addedLater].find((entry) => entry.taskId === input.taskId)!;
      item.resultStatus = "rescheduled"; item.rescheduledToDate = input.targetDate; item.canReschedule = false;
    } else if (url.pathname.endsWith("/complete") || url.pathname.endsWith("/uncomplete")) {
      if (failExecution) return Response.json({ error: "TASK_DATE_NOT_CURRENT" }, { status: 409 });
      const item = [...current.items.mustDo, ...current.items.plan, ...current.items.addedLater].find((entry) => entry.taskId === input.taskId)!;
      const completed = url.pathname.endsWith("/complete");
      item.resultStatus = completed ? "completed" : "pending";
      item.completedAtOnDay = completed ? "2026-10-25T01:00:00Z" : null;
    } else if (url.pathname.endsWith("/commit")) {
      current.dailyPlan = { id: "daily", status: "committed", snapshotCreatedAt: "2026-10-22T03:00:00Z" };
    } else if (url.pathname.endsWith("/remove-item")) {
      current.items.mustDo = current.items.mustDo.filter((item) => item.taskId !== input.taskId);
      current.items.plan = current.items.plan.filter((item) => item.taskId !== input.taskId);
    } else {
      if (failNextPut) { failNextPut = false; return new Response(null, { status: 503 }); }
      const added = url.pathname.endsWith("/add-later");
      current.dailyPlan ??= { id: "daily", status: "draft", snapshotCreatedAt: null };
      const item: TodayItem = { id: input.taskId, taskId: input.taskId, title: titles.get(input.taskId)!,
        origin: added ? "added_later" : "initial", priority: input.priority, resultStatus: "pending",
        plannedStartTime: null, plannedEndTime: null, completedAtOnDay: null, rescheduledToDate: null, canReschedule: false };
      if (added) current.items.addedLater.push(item);
      else {
        current.items.mustDo = current.items.mustDo.filter((old) => old.taskId !== input.taskId);
        current.items.plan = current.items.plan.filter((old) => old.taskId !== input.taskId);
        current.items[input.priority === "must_do" ? "mustDo" : "plan"].push(item);
      }
    }
    return Response.json({ data: {}, effects: [] });
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

async function ready() {
  await screen.findByText("计划草稿");
  await waitFor(() => expect((screen.getByRole("button", { name: "新增任务" }) as HTMLButtonElement).disabled).toBe(false));
}
async function confirmPlan() {
  fireEvent.click(screen.getByRole("button", { name: "确认今日计划" }));
  await screen.findByRole("dialog", { name: "确认今日计划？" });
  fireEvent.click(screen.getByRole("button", { name: "确认并保存" }));
  await screen.findByText("计划已确认");
}
function openCreate() {
  fireEvent.click(screen.getByRole("button", { name: "新增任务" }));
}
async function add(title: string, later = false, priority: "plan" | "must_do" = "plan") {
  openCreate();
  fireEvent.change(screen.getByLabelText("任务名称"), { target: { value: title } });
  fireEvent.change(screen.getByLabelText("加入分组"), { target: { value: priority } });
  fireEvent.click(screen.getByRole("button", { name: later ? "创建并稍后新增" : "创建并加入草稿" }));
  await screen.findByText(title);
  await waitFor(() => expect(screen.queryByLabelText("任务名称")).toBeNull());
}

describe("Today Desktop", () => {
  it("shows compact accessible actions and toggles Draft controls without writing", async () => {
    render(<TodayPage accessToken="browser-session" />); await ready();
    await add("Hidden controls");
    expect(screen.queryByLabelText("Hidden controls的优先级")).toBeNull();
    expect(screen.queryByRole("button", { name: "移除Hidden controls" })).toBeNull();
    const before = fetchMock.mock.calls.length;
    const edit = screen.getByRole("button", { name: "编辑计划草稿" });
    fireEvent.click(edit);
    expect(edit.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByLabelText("Hidden controls的优先级")).toBeTruthy();
    fireEvent.click(edit);
    expect(screen.queryByLabelText("Hidden controls的优先级")).toBeNull();
    expect(fetchMock.mock.calls).toHaveLength(before);
    expect(screen.getByRole("button", { name: "新增任务" }).getAttribute("title")).toBe("新增任务");
    expect((screen.getByRole("button", { name: "周" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "月" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("requires confirmation, allows cancel/Escape and sends Commit only on final confirmation", async () => {
    render(<TodayPage accessToken="browser-session" />); await ready(); await add("Confirm once");
    const commits = () => fetchMock.mock.calls.filter(([url]) => url.pathname.endsWith("/commit")).length;
    fireEvent.click(screen.getByRole("button", { name: "确认今日计划" }));
    await screen.findByRole("dialog", { name: "确认今日计划？" });
    expect(commits()).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "返回编辑" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(day().dailyPlan?.status).toBe("draft");
    fireEvent.click(screen.getByRole("button", { name: "确认今日计划" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(commits()).toBe(0);
    await confirmPlan();
    expect(commits()).toBe(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect((screen.getByRole("button", { name: "编辑计划草稿" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("keeps a failed Commit in the confirmation dialog and retries the same command", async () => {
    render(<TodayPage accessToken="browser-session" />); await ready(); await add("Retry confirm");
    const server = fetchMock.getMockImplementation()!;
    let reject = true;
    fetchMock.mockImplementation(async (url, options) => {
      if (url.pathname.endsWith("/commit") && reject) return new Response(null, { status: 409 });
      return server(url, options);
    });
    fireEvent.click(screen.getByRole("button", { name: "确认今日计划" }));
    fireEvent.click(await screen.findByRole("button", { name: "确认并保存" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByRole("alert")).toBeTruthy();
    expect(day().dailyPlan?.status).toBe("draft");
    reject = false;
    fireEvent.click(screen.getByRole("button", { name: "确认并保存" }));
    await screen.findByText("计划已确认");
    expect(created).toBe(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("blocks duplicate confirmation and Escape while the Commit request is pending", async () => {
    render(<TodayPage accessToken="browser-session" />); await ready(); await add("Pending confirmation");
    const server = fetchMock.getMockImplementation()!;
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    fetchMock.mockImplementation(async (url, options) => {
      if (url.pathname.endsWith("/commit")) await pending;
      return server(url, options);
    });
    fireEvent.click(screen.getByRole("button", { name: "确认今日计划" }));
    fireEvent.click(await screen.findByRole("button", { name: "确认并保存" }));
    const saving = await screen.findByRole("button", { name: "正在确认…" });
    expect((saving as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "返回编辑" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(saving);
    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(fetchMock.mock.calls.filter(([url]) => url.pathname.endsWith("/commit"))).toHaveLength(1);
    release();
    await screen.findByText("计划已确认");
  });

  it("supports keyboard dismissal of inline creation without losing the draft", async () => {
    render(<TodayPage accessToken="browser-session" />); await ready();
    fireEvent.click(screen.getByRole("button", { name: "新增任务" }));
    fireEvent.change(screen.getByLabelText("任务名称"), { target: { value: "Keep inline draft" } });
    fireEvent.keyDown(screen.getByLabelText("任务名称"), { key: "Escape" });
    expect(screen.queryByLabelText("任务名称")).toBeNull();
    expect(created).toBe(0);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "新增任务" }));
    openCreate();
    expect((screen.getByLabelText("任务名称") as HTMLInputElement).value).toBe("Keep inline draft");
  });

  it("renders persisted server qualification and refreshes it after Complete / Uncomplete and Added Later", async () => {
    render(<TodayPage accessToken="browser-session" />); await ready();
    await add("Qualification task");
    await confirmPlan();
    await screen.findByText("计划已确认");
    const server = fetchMock.getMockImplementation()!;
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    fetchMock.mockImplementation(async (url, options) => {
      if (url.pathname.endsWith("/complete")) await pending;
      const result = await server(url, options);
      // Fixture responses, not a frontend qualification implementation.
      if (url.pathname.endsWith("/complete")) day().dailyStatus = {
        available: true, totalItems: 1, completedItems: 1, mustDoItems: 0,
        completedMustDoItems: 0, completionRate: 100, isQualified: true,
        qualifiedAt: "2026-10-26T01:00:00Z", calculatedAt: "2026-10-26T01:00:00Z",
      };
      if (url.pathname.endsWith("/uncomplete")) day().dailyStatus = {
        available: true, totalItems: 1, completedItems: 0, mustDoItems: 0,
        completedMustDoItems: 0, completionRate: 0, isQualified: false,
        qualifiedAt: null, calculatedAt: "2026-10-26T02:00:00Z",
      };
      if (url.pathname.endsWith("/add-later")) day().dailyStatus = {
        available: true, totalItems: 2, completedItems: 0, mustDoItems: 0,
        completedMustDoItems: 0, completionRate: 0, isQualified: false,
        qualifiedAt: null, calculatedAt: "2026-10-26T03:00:00Z",
      };
      return result;
    });
    fireEvent.click(screen.getByRole("checkbox"));
    await screen.findByText("正在保存…");
    expect(screen.queryByText("今日已达标")).toBeNull();
    release();
    await screen.findByText("今日已达标");
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("100");
    fireEvent.click(screen.getByRole("checkbox"));
    await screen.findByText("今日尚未达标");
    expect(screen.getByText("0 / 1")).toBeTruthy();
    await add("New denominator", true);
    await screen.findByText("0 / 2");
  });

  it("keeps the add form collapsed by default and preserves input when toggled", async () => {
    render(<TodayPage accessToken="browser-session" />); await ready();
    expect(screen.queryByRole("form", { name: "新增任务" })).toBeNull();
    expect(screen.getByRole("button", { name: "新增任务" }).getAttribute("aria-expanded")).toBe("false");
    openCreate();
    expect(document.activeElement).toBe(screen.getByLabelText("任务名称"));
    fireEvent.change(screen.getByLabelText("任务名称"), { target: { value: "Unsubmitted draft" } });
    fireEvent.click(screen.getByRole("button", { name: "新增任务" }));
    expect(screen.queryByLabelText("任务名称")).toBeNull();
    expect(created).toBe(0);
    openCreate();
    expect((screen.getByLabelText("任务名称") as HTMLInputElement).value).toBe("Unsubmitted draft");
    expect((screen.getByRole("button", { name: "确认今日计划" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows loading and blocks duplicate writes and date changes while saving", async () => {
    render(<TodayPage accessToken="browser-session" />);
    expect(screen.getByText("正在加载每日计划…")).toBeTruthy();
    await ready();
    openCreate();
    const server = fetchMock.getMockImplementation()!;
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    fetchMock.mockImplementation(async (url: URL, options: RequestInit) => {
      if (url.pathname.endsWith("/create")) await pending;
      return server(url, options);
    });
    fireEvent.change(screen.getByLabelText("任务名称"), { target: { value: "Pending task" } });
    fireEvent.click(screen.getByRole("button", { name: "创建并加入草稿" }));
    await screen.findByText("正在保存…");
    expect((screen.getByRole("button", { name: "创建并加入草稿" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "后一天" }) as HTMLButtonElement).disabled).toBe(true);
    release();
    await screen.findByText("Pending task");
    expect(created).toBe(1);
  });

  it("creates, changes priority, removes, commits, adds later and reloads server truth", async () => {
    const view = render(<TodayPage accessToken="browser-session" />); await ready();
    expect((screen.getByRole("button", { name: "确认今日计划" }) as HTMLButtonElement).disabled).toBe(true);
    await add("Prepare report");
    fireEvent.click(screen.getByRole("button", { name: "编辑计划草稿" }));
    fireEvent.change(screen.getByLabelText("Prepare report的优先级"), { target: { value: "must_do" } });
    await waitFor(() => expect(within(screen.getByRole("region", { name: "必须完成" })).queryByText("Prepare report")).not.toBeNull());
    fireEvent.change(screen.getByLabelText("Prepare report的优先级"), { target: { value: "plan" } });
    await waitFor(() => expect(within(screen.getByRole("region", { name: "计划" })).queryByText("Prepare report")).not.toBeNull());
    await add("Remove me");
    fireEvent.click(screen.getByRole("button", { name: "移除Remove me" }));
    await waitFor(() => expect(screen.queryByText("Remove me")).toBeNull());
    await confirmPlan();
    await screen.findByText("计划已确认");
    expect(screen.queryByLabelText("Prepare report的优先级")).toBeNull();
    expect(screen.queryByRole("button", { name: "确认今日计划" })).toBeNull();
    await add("Read later", true);
    await add("Later must", true, "must_do");
    const plan = within(screen.getByRole("region", { name: "计划" }));
    const mustDo = within(screen.getByRole("region", { name: "必须完成" }));
    expect(plan.getByText("Read later")).toBeTruthy();
    expect(mustDo.getByText("Later must")).toBeTruthy();
    expect(plan.getByRole("heading").textContent).toBe("计划2");
    expect(mustDo.getByRole("heading").textContent).toBe("必须完成1");
    expect(screen.getAllByText(/新增$/)).toHaveLength(2);
    expect(screen.queryByRole("region", { name: "稍后新增" })).toBeNull();
    expect(day().items.plan[0].taskId).toBe("task-1");
    expect(created).toBe(4);
    view.unmount(); render(<TodayPage accessToken="browser-session" />);
    await screen.findByText("计划已确认"); await screen.findByText("Read later");
    expect(screen.getAllByText("尚未实现")).toHaveLength(1);
    expect(screen.getAllByRole("checkbox")).toHaveLength(3);
  });

  it("retries a failed join using the existing Task", async () => {
    render(<TodayPage accessToken="browser-session" />); await ready(); failNextPut = true;
    openCreate();
    fireEvent.change(screen.getByLabelText("任务名称"), { target: { value: "Keep identity" } });
    fireEvent.click(screen.getByRole("button", { name: "创建并加入草稿" }));
    await screen.findByRole("alert");
    expect(created).toBe(1);
    expect((screen.getByRole("button", { name: "新增任务" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "后一天" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "重试加入此任务" }));
    await screen.findByText("Keep identity");
    expect(created).toBe(1); expect(day().items.plan).toHaveLength(1);
  });

  it("shows read errors, retries, validates empty titles and switches dates", async () => {
    failReads = true; render(<TodayPage accessToken="browser-session" />);
    await screen.findByRole("alert"); expect(screen.queryByLabelText("任务名称")).toBeNull();
    failReads = false; fireEvent.click(screen.getByRole("button", { name: "刷新" })); await ready();
    openCreate();
    fireEvent.change(screen.getByLabelText("任务名称"), { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "创建并加入草稿" }));
    await screen.findByText("请输入任务名称。"); expect(created).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "后一天" }));
    await waitFor(() => expect((screen.getByLabelText("选择日期") as HTMLInputElement).value).toBe(shiftDate(localDate(), 1)));
    expect(screen.queryByText("请输入任务名称。")).toBeNull();
    await ready(); fireEvent.click(screen.getByRole("button", { name: "今天" })); await ready();
  });

  it("renders schedule context and keeps failed refreshes from enabling stale edits", async () => {
    day().schedule.timedTasks.push({ planningItemId: "p", dailyPlanItemId: null, taskId: "t", title: "Scheduled task",
      startTime: "10:00:00", endTime: "11:00:00", countsTowardDaily: false });
    render(<TodayPage accessToken="browser-session" />); await ready();
    expect(screen.getByText("Scheduled task")).toBeTruthy();
    expect(screen.getByText(/未加入每日计划/)).toBeTruthy();
    openCreate();
    failReads = true; fireEvent.click(screen.getByRole("button", { name: "刷新" }));
    await screen.findByRole("alert");
    expect((screen.getByRole("button", { name: "创建并加入草稿" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("disables completion in Draft", async () => {
    render(<TodayPage accessToken="browser-session" />); await ready();
    await add("Draft item");
    const checkbox = screen.getByRole("checkbox") as HTMLInputElement;
    const callsBefore = fetchMock.mock.calls.length;
    expect(checkbox.disabled).toBe(true);
    checkbox.click();
    expect(fetchMock.mock.calls).toHaveLength(callsBefore);
    expect(day().items.plan[0].resultStatus).toBe("pending");
  });

  it("waits for backend success to show completion, can uncomplete and reloads persisted execution", async () => {
    const view = render(<TodayPage accessToken="browser-session" />); await ready();
    await add("Persisted task");
    await confirmPlan();
    await screen.findByText("计划已确认");
    const server = fetchMock.getMockImplementation()!;
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    fetchMock.mockImplementation(async (url: URL, options: RequestInit) => {
      if (url.pathname.endsWith("/complete")) await pending;
      return server(url, options);
    });
    const checkbox = screen.getByRole("checkbox") as HTMLInputElement;
    fireEvent.click(checkbox);
    await screen.findByText("正在保存…");
    expect(checkbox.checked).toBe(false);
    expect(checkbox.disabled).toBe(true);
    release();
    await waitFor(() => expect(checkbox.checked).toBe(true));
    expect(day().items.plan[0].completedAtOnDay).not.toBeNull();
    view.unmount(); render(<TodayPage accessToken="browser-session" />);
    await screen.findByText("Persisted task");
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole("checkbox"));
    await waitFor(() => expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(false));
    expect(day().items.plan[0].completedAtOnDay).toBeNull();
  });

  it("keeps a failed completion unchecked and displays the server conflict", async () => {
    render(<TodayPage accessToken="browser-session" />); await ready();
    await add("Keep pending");
    await confirmPlan();
    await screen.findByText("计划已确认"); failExecution = true;
    fireEvent.click(screen.getByRole("checkbox"));
    await screen.findByText("只能更新用户时区当天的执行状态，请刷新日期。");
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
    expect(day().items.plan[0].resultStatus).toBe("pending");
  });

  it("uses server eligibility instead of the browser date and disables other dates", async () => {
    render(<TodayPage accessToken="browser-session" />); await ready();
    await add("Other date");
    await confirmPlan();
    await screen.findByText("计划已确认");
    executionDate = shiftDate(localDate(), -1);
    const todayRequest = fetchMock.mock.calls.find(([url]) => url.pathname === "/api/today");
    expect(todayRequest?.[0].searchParams.has("date")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "刷新" }));
    await ready();
    expect((screen.getByLabelText("选择日期") as HTMLInputElement).value).toBe(executionDate);
    fireEvent.click(screen.getByRole("button", { name: "后一天" }));
    await screen.findByText(/仅可勾选账号时区/);
    expect((screen.getByRole("checkbox") as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "今天" }));
    await ready();
    expect((screen.getByLabelText("选择日期") as HTMLInputElement).value).toBe(executionDate);
  });

  it("reschedules a historical pending item using server Today, waits for success and reloads history", async () => {
    executionDate = shiftDate(localDate(), 1); // Browser date is historical in this user's timezone.
    const view = render(<TodayPage accessToken="browser-session" />); await ready();
    fireEvent.click(screen.getByRole("button", { name: "前一天" }));
    await ready();
    await add("Historical pending"); await confirmPlan();
    const marker = screen.getByRole("checkbox") as HTMLInputElement;
    expect(marker.disabled).toBe(true);
    const server = fetchMock.getMockImplementation()!;
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    fetchMock.mockImplementation(async (url, options) => {
      if (url.pathname.endsWith("/reschedule")) await pending;
      return server(url, options);
    });
    fireEvent.click(await screen.findByRole("button", { name: "改期Historical pending" }));
    const dialog = screen.getByRole("dialog", { name: "改期任务" });
    const input = screen.getByLabelText("目标日期") as HTMLInputElement;
    expect(input.min).toBe(shiftDate(executionDate, 1));
    const targetDate = shiftDate(executionDate, 2);
    fireEvent.change(input, { target: { value: targetDate } });
    fireEvent.click(screen.getByRole("button", { name: "确认改期" }));
    await screen.findByText("正在改期…");
    expect(input.disabled).toBe(true);
    expect((within(dialog).getByRole("button", { name: "取消" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(day().items.plan[0].resultStatus).toBe("pending");
    release();
    await screen.findByText(new RegExp(`已改期 → ${targetDate}`));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect((screen.getByRole("checkbox") as HTMLInputElement).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "改期Historical pending" })).toBeNull();
    const call = fetchMock.mock.calls.find(([url]) => url.pathname.endsWith("/reschedule"))!;
    expect(JSON.parse(call[1].body as string)).toEqual({ date: localDate(), taskId: "task-1", targetDate });
    expect(days.has(targetDate)).toBe(false);
    view.unmount(); render(<TodayPage accessToken="browser-session" />);
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "前一天" }));
    await screen.findByText(new RegExp(`已改期 → ${targetDate}`));
  });

  it("keeps a failed reschedule's chosen date and retries the same command without a new Task", async () => {
    render(<TodayPage accessToken="browser-session" />); await ready();
    await add("Retry reschedule"); await confirmPlan();
    const server = fetchMock.getMockImplementation()!;
    let reject = true;
    fetchMock.mockImplementation(async (url, options) => {
      if (url.pathname.endsWith("/reschedule") && reject) return new Response("unavailable", { status: 503 });
      return server(url, options);
    });
    fireEvent.click(await screen.findByRole("button", { name: "改期Retry reschedule" }));
    const targetDate = shiftDate(executionDate, 3);
    fireEvent.change(screen.getByLabelText("目标日期"), { target: { value: targetDate } });
    fireEvent.click(screen.getByRole("button", { name: "确认改期" }));
    await screen.findByRole("alert");
    expect(day().items.plan[0].resultStatus).toBe("pending");
    expect((screen.getByLabelText("目标日期") as HTMLInputElement).value).toBe(targetDate);
    reject = false;
    fireEvent.click(screen.getByRole("button", { name: "重试改期" }));
    await screen.findByText(new RegExp(`已改期 → ${targetDate}`));
    expect(created).toBe(1);
    const requests = fetchMock.mock.calls.filter(([url]) => url.pathname.endsWith("/reschedule"));
    expect(requests).toHaveLength(2);
    expect(requests[0][1].body).toBe(requests[1][1].body);
  });

  it("allows cancelling date selection and hides reschedule for Draft, completed, terminal or future items", async () => {
    render(<TodayPage accessToken="browser-session" />); await ready(); await add("Eligibility");
    expect(screen.queryByRole("button", { name: "改期Eligibility" })).toBeNull();
    await confirmPlan();
    fireEvent.click(await screen.findByRole("button", { name: "改期Eligibility" }));
    fireEvent.change(screen.getByLabelText("目标日期"), { target: { value: executionDate } });
    expect((screen.getByRole("button", { name: "确认改期" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(fetchMock.mock.calls.filter(([url]) => url.pathname.endsWith("/reschedule"))).toHaveLength(0);
    for (const resultStatus of ["completed", "cancelled", "incomplete", "rescheduled"] as const) {
      day().items.plan[0].resultStatus = resultStatus;
      fireEvent.click(screen.getByRole("button", { name: "刷新" }));
      await waitFor(() => expect(screen.queryByRole("button", { name: "改期Eligibility" })).toBeNull());
      await waitFor(() => expect((screen.getByRole("button", { name: "刷新" }) as HTMLButtonElement).disabled).toBe(false));
    }
    day().items.plan[0].resultStatus = "pending";
    fireEvent.click(screen.getByLabelText("选择日期"));
    executionDate = shiftDate(localDate(), -1);
    // Refetch the same explicit date while the account day differs.
    fireEvent.click(screen.getByRole("button", { name: "前一天" }));
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "后一天" }));
    await waitFor(() => expect((screen.getByRole("button", { name: "刷新" }) as HTMLButtonElement).disabled).toBe(false));
    expect(screen.queryByRole("button", { name: "改期Eligibility" })).toBeNull();
  });

  it("persists Added Later completion and keeps a failed uncomplete checked", async () => {
    render(<TodayPage accessToken="browser-session" />); await ready();
    await add("Initial task");
    await confirmPlan();
    await screen.findByText("计划已确认");
    await add("Added Later execution", true);
    const checkbox = screen.getByRole("checkbox", { name: "完成任务：Added Later execution" }) as HTMLInputElement;
    fireEvent.click(checkbox);
    await waitFor(() => expect(checkbox.checked).toBe(true));
    failExecution = true;
    fireEvent.click(checkbox);
    await screen.findByText("只能更新用户时区当天的执行状态，请刷新日期。");
    expect(checkbox.checked).toBe(true);
    expect(day().items.addedLater[0].resultStatus).toBe("completed");
    expect(day().items.plan[0].resultStatus).toBe("pending");
  });
});
